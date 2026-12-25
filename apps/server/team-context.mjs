import {fileURLToPath} from 'node:url';
import {readFile,writeFile,rename,mkdir} from 'node:fs/promises';
import {dirname} from 'node:path';
import {RESIDENT_JOBS,jobOf} from '../../shared/game-rules/teams.js';
import {RULES_CORE,RULES_REF,RULES_VER,RULES_DIFF} from '../../shared/protocol/dict-v1.js';
import {reportHistory,validateMsg,renderForHuman,containsSecret} from '../../shared/protocol/msg-v1.js';

export const reportQuestion=value=>typeof value==='string'?value:typeof value?.q==='string'?value.q:'';
const clip=(s,n)=>String(s??'').replace(/\s+/g,' ').trim().slice(0,n);
const ZONE_KO={running:'일하는 중',working:'일하는 중',idle:'쉬는 중',waiting:'대표님 답 기다림',attention:'오류로 멈춤'};

const RULES=`${RULES_CORE}\n\n${RULES_REF}`;
export {RULES_VER,RULES_CORE,RULES_REF};
const KEY=/^(villager|orca):[A-Za-z0-9_-]{6,100}$/;
const ACTIVE_MS=6*3600000;
const shortReport=report=>({result:report.result,ask:reportQuestion(report.ask),at:report.at});

function activeSessions(rows,now){
  const seen=new Set();
  const sessions=[];
  for(const row of rows){
    if(seen.has(row.id))continue;
    seen.add(row.id);
    const resident=row.label==='실장'||RESIDENT_JOBS.includes(jobOf(row.label));
    const active=row.group==='running'||(row.updatedAt&&now-row.updatedAt<ACTIVE_MS);
    if(!resident&&!active)continue;
    sessions.push({
      key:`villager:${row.id}`,name:clip(row.label,40),
      state:ZONE_KO[row.group]||ZONE_KO[row.status]||clip(row.status,20),
      lastAt:row.updatedAt||null,doing:row.doing||null,
    });
  }
  return sessions;
}

export function buildTeamContext(snap,{now=Date.now(),me=null,rv=null,since=0,includeRules=false}={}){
  const omitRef=!includeRules&&rv===RULES_VER;
  const rulesBlock={
    rulesVer:RULES_VER,
    rulesCore:RULES_CORE,
    ...(omitRef?{}:{rulesRef:RULES_REF,rules:RULES}),
    ...(rv&&rv!==RULES_VER?{staleRules:true,rulesDiff:RULES_DIFF[RULES_VER]||null}:{}),
  };
  const villager=snap?.work?.villager;
  const sessions=activeSessions([...(villager?.current||[]),...(villager?.recent||[])],now);
  if(!KEY.test(me||''))return {at:now,sessions,...rulesBlock};
  const report=snap?.reports?.[me]||null;
  const sinceMs=Math.max(0,Number(since)||0);
  const history=report?[report,...[...(report.hist||[])].reverse()].filter(item=>!sinceMs||(item.at||0)>sinceMs):[];
  return {
    at:now,
    mine:{
      key:me,name:sessions.find(session=>session.key===me)?.name||null,
      lastReport:report?shortReport(report):null,
      handoffs:snap?.handoffs?.(me)||{out:[],in:[]},
      recentReports:history.slice(0,sinceMs?20:5).map(shortReport),
    },
    others:{
      sessions:sessions.filter(session=>session.key!==me&&session.state!=='쉬는 중').map(({key,name,state})=>({key,name,state})),
    },
    note:omitRef?'전체 규칙이 필요하면 ?rules=1 또는 rv 없이 다시 조회하세요.':'전체가 필요하면 for 없이 다시 조회하세요.',
    ...rulesBlock,
  };
}

export const PRESETS=[
  {id:'any.status',label:'지금 상태 보고',desc:'하는 일 · 막힌 것 3줄',
    text:'지금 하는 일, 막힌 것, 대표님께 필요한 것을 3줄로 보고해 주세요. 없으면 「없음」.'},
];

export function presetMessage(text,{key}){
  if(!KEY.test(key))throw Error('invalid_key');
  const brief=fileURLToPath(new URL('./brief.mjs',import.meta.url));
  return `${String(text).trim()}\n핵심 금지: 승인 전 머지·배포·발송·비용·푸시·PR, 운영DB쓰기·비밀출력·질문창\n먼저 node "${brief}" ${key}`;
}

export function createReports({file,now=()=>Date.now(),verifyEv=null,checkRecord=null,onSaved=null}){
  let cur=null;
  let loading=null;
  let saving=Promise.resolve();
  const isRecord=value=>Boolean(value)&&typeof value==='object'&&!Array.isArray(value);
  const load=()=>{
    if(cur)return Promise.resolve(cur);
    loading??=(async()=>{
      let next={items:{}};
      try{
        const parsed=JSON.parse(await readFile(file,'utf8'));
        if(isRecord(parsed)&&isRecord(parsed.items)){
          const items=Object.fromEntries(Object.entries(parsed.items).filter(([,value])=>isRecord(value)));
          next={...parsed,items};
        }
      }catch{}
      cur=next;
      return cur;
    })();
    return loading;
  };
  const commit=build=>{
    const job=saving.catch(()=>{}).then(async()=>{
      await load();
      const at=now();
      const {next,saved}=build(cur,at);
      await mkdir(dirname(file),{recursive:true});
      const tmp=file+'.tmp';
      await writeFile(tmp,JSON.stringify(next),{mode:0o600});
      await rename(tmp,file);
      cur=next;
      return {at,saved};
    });
    saving=job.catch(()=>{});
    return job;
  };
  return {
    load,
    view(){return cur?.items||{};},
    async set(body){
      await load();
      const key=String(body?.key||'');if(!/^(villager|orca):[A-Za-z0-9_-]{6,100}$/.test(key))return {error:'invalid',status:400};
      // 쓰기 직전 무상태 버전 관문: rv를 명시했는데 낡았으면 426 + rulesDiff + rulesCore 반환
      if(body?.rv&&String(body.rv)!==RULES_VER){
        return {error:'stale_rules',status:426,currentRv:RULES_VER,rulesDiff:RULES_DIFF[RULES_VER]||null,rulesCore:RULES_CORE};
      }
      let result,why,ask,meta={};
      if(body?.v===1){
        const options={currentRv:RULES_VER,resultText:body?.result||body?.goal||''};
        const format=validateMsg(body,options);
        if(!format.ok)return {error:format.error,status:format.status,missing:format.missing,errors:format.errors,field:format.field};
        const checked=new Map();
        // 저장되는 8개까지만 외부 대조한다. 나머지는 주장으로 남긴다.
        if(checkRecord)await Promise.all((body.ev||[]).slice(0,8).map(async e=>{
          if(!['cmd','db','pr'].includes(e.t))return;
          try{checked.set(e,await checkRecord(e));}catch{/* 조회 실패는 주장만 표시 */}
        }));
        const val=validateMsg(body,{...options,verifyEv:e=>checked.get(e)??verifyEv?.(e)});
        const h=renderForHuman(body,val);
        result=clip(body?.result||h.result,200);
        why=clip(body?.why||h.why,400);
        ask=h.ask;
        meta={v:1,re:body?.re?clip(body.re,40):null,badge:val.badge,badgeKo:val.badgeKo,unk:h.unk,warnings:val.warnings,staleRef:val.staleRef,msgV1:{kind:body.kind,status:body.status||null,id:body.id||null,re:body.re||null,ban:body.ban||[],unk:body.unk||[],ev:(val.evChecks||[]).slice(0,8)}};
      }else{
        result=clip(body?.result,200);why=clip(body?.why,400);ask=clip(reportQuestion(body?.ask),240);
        if(body?.re)meta={re:clip(body.re,40)};
      }
      if(!result)return {error:'invalid',status:400};
      // 모든 보고(구형 자유문 포함)에 비밀값·토큰·DB 주소 필터 적용
      if(containsSecret(result)||containsSecret(why)||containsSecret(ask)){
        return {error:'secret_detected',status:400};
      }
      const {at,saved}=await commit((current,timestamp)=>{
        const nextItems={...current.items};
        const prev=nextItems[key];
        const hist=reportHistory(prev);
        const entry={result,why,ask,at:timestamp,...meta,hist};
        nextItems[key]=entry;
        const cut=timestamp-7*86400000;
        const askedCut=timestamp-90*86400000;
        for(const [itemKey,value] of Object.entries(nextItems)){
          const asked=[value,...(value.hist||[])].some(item=>item.ask);
          if(value.at<(asked?askedCut:cut))delete nextItems[itemKey];
        }
        return {next:{...current,items:nextItems},saved:entry};
      });
      // 다음 보고가 이미 들어왔어도 이번에 저장한 본문으로 연결한다.
      if(onSaved)try{await onSaved(key,saved);}catch{console.warn('보고 즉시 전달 실패 · 주기 검사에서 재확인');}
      const remindRv=!body?.rv?{currentRv:RULES_VER,rulesCore:RULES_CORE}:{};
      return {ok:true,id:`${key}@${at}`,at,...remindRv,...(meta.badge?{badge:meta.badge,badgeKo:meta.badgeKo,warnings:meta.warnings,staleRef:meta.staleRef}:{})};
    },
  };
}
