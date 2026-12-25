import {readFile,writeFile,mkdir,rename} from 'node:fs/promises';
import {dirname} from 'node:path';
import {randomUUID} from 'node:crypto';

import {validateMsg,containsSecret} from '../../shared/protocol/msg-v1.js';
import {BAN_FLAGS} from '../../shared/protocol/dict-v1.js';

function structuredAsk(b){
 if(containsSecret(JSON.stringify(b)))return {error:'secret_detected',status:400};
 const valid=validateMsg(b);
 if(!valid.ok)return {error:valid.error,status:400,errors:valid.errors,missing:valid.missing};
 if((b.key&&b.src&&b.key!==b.src)||(b.to&&b.dst&&b.to!==b.dst))return {error:'address_mismatch',status:400};
 if(typeof b.goal!=='string'||b.goal.length>80||(b.accept!=null&&(typeof b.accept!=='string'||b.accept.length>120)))return {error:'invalid_goal',status:400};
 for(const items of [b.do,b.ref,b.unk,b.ask?.opts]){
  if(items!==undefined&&(!Array.isArray(items)||items.some(x=>typeof x!=='string')))return {error:'invalid_items',status:400};
 }
 if(b.ask!=null&&typeof b.ask.q!=='string')return {error:'invalid_ask',status:400};
 if(['id','re','spec','text','file'].some(k=>b[k]!=null&&typeof b[k]!=='string'))return {error:'invalid_field',status:400};
 const {v,kind,rv,id,re,spec,goal,do:steps,ban,ref,accept,unk,ask}=b;
 const ev=b.ev?.map(({t,at,out})=>({t,at,out}));
 const msg={v,kind,rv,id,re,spec,goal,do:steps,ban,ref,accept,unk,ask,ev};
 const text=[goal,b.text,steps?.join(' · '),accept&&'완료 기준 '+accept,
  ban?.length&&'금지 '+ban.map(x=>BAN_FLAGS[x]).join(' · '),ref?.join(' · '),
  spec&&'기준 '+spec,unk.length&&'미확인 '+unk.join(' · '),ask?.q,ask?.opts?.join(' / '),
  ask?.opts?.[ask.rec]&&'추천 '+ask.opts[ask.rec],ev?.map(e=>[e.t,e.at,e.out].join(' ')).join(' · ')].filter(Boolean).join('\n');
 if(text.length>3000)return {error:'too_long',status:400};
 return {msg,text};
}

const KEY=/^(villager|orca):[A-Za-z0-9_-]{6,100}$/;
export function recipientIndex(provider,rows,doc){
 const listed=new Set();
 const layers=[doc,doc?.result,doc?.data,doc?.result?.data];
 if(layers.some(x=>x?.error||x?.ok===false))return {reason:'unavailable'};
 let partial=layers.some(x=>
  x?.truncated||x?.hasMore||x?.has_more||x?.nextCursor||x?.next_cursor||x?.total>rows.length);
 for(const row of rows){
  if(row?.archivedAt||row?.archived_at||row?.deletedAt||row?.deleted_at||row?.archived===true||
     row?.deleted===true||/^(archived|deleted)$/i.test(row?.status??row?.state))continue;
  const ids=(provider==='villager'?[row?.id,row?.sessionId,row?.session_id,row?.shortId]:[row?.orcaSessionId])
    .filter(id=>typeof id==='string'&&KEY.test(provider+':'+id));
  if(!ids.length)partial=true;
  for(const id of ids){
   listed.add(id);
   if(provider==='villager'&&id.startsWith('ses_'))listed.add(id.slice(4));
  }
 }
 return {listed,partial};
}

export function createRecipientCheck(lookup){
 const pending=new Map();
 return async target=>{
  const [provider,id]=target.split(':');
  if(!pending.has(provider))pending.set(provider,Promise.resolve().then(()=>lookup(provider))
    .finally(()=>pending.delete(provider)));
  const result=await pending.get(provider);
  if(result?.reason||!result?.listed)return null;
  if(result.listed.has(id))return true;
  return result.partial?null:false;
 };
}

const UNREAD_MS=10*60000,QUIET_MS=20*60000,QUIET_EVERY=5*60000,NUDGE_AGE=24*3600000;

export function createWatches({file,loadWorker,checkRecipient,wake,send=async()=>null,sendState=()=>null,reportOf=()=>null,now=()=>Date.now(),log=()=>{}}){
 let db={version:1,items:[]};let ticking=false,nudging=false;
 let loading;
 const L=()=>loading??=(async()=>{try{db=JSON.parse(await readFile(file,'utf8'));db.items??=[];}catch(e){if(e.code!=='ENOENT')throw e;}})();
 let saving=Promise.resolve();
 const S=()=>saving=saving.catch(()=>{}).then(async()=>{await mkdir(dirname(file),{recursive:true});await writeFile(file+'.tmp',JSON.stringify(db,null,1));await rename(file+'.tmp',file);});
 const fire=async(w,text,report)=>{w.state='fired';w.firedAt=now();w.result=text.slice(0,300);
  if(report){w.reportedAt=report.at;
   if(report.msgV1?.kind==='done'&&report.msgV1.status==='ok')w.completedAt=report.at;
  }
  try{await wake(w.key,`[시그렌 지켜보기 결과] ${text}${w.note?`\n맡겨 둔 메모: ${w.note}`:''}`,report?{kind:'result',watchId:w.id,from:w.target,original:w.text,body:report.result,why:report.why,ask:report.ask}:{kind:'notice',watchId:w.id});}catch(e){w.state='wake_failed';}
  log(`[watch] ${w.key} ← ${text.slice(0,80)}`);};
 // 일치 검사부터 fire의 상태 변경까지 기다리지 않아 주기 검사와 겹쳐도 한 번만 깨운다.
 function matches(w,x){
   const id8=w.id.slice(0,8),tag=`[부탁 ${id8}]`,text=String(x?.result||'');
   return x&&x.at>w.at&&(text.includes(tag)||x.re===id8||x.re===w.id);
 }
 const savedReport=w=>{
  const latest=reportOf(w.target);
  return latest&&[latest,...(latest.hist||[])].find(x=>matches(w,x));
 };
 async function nudgeAll(){
  const t=now(),late=new Map(),quiet=new Map(),put=(m,k,w)=>m.set(k,[...(m.get(k)||[]),w]);
  // 다른 사람의 결과를 기다리는 중이면 멈춘 것이 아니다. 조회하는 사이 바뀔 수 있어 보내기 직전에도 본다.
  const stalled=w=>w.state==='watching'&&w.received!=null&&!w.quietAt&&now()-Math.max(w.received,w.acked,w.startedAt||0)>=QUIET_MS&&
   !db.items.some(x=>x.key===w.target&&x.state==='watching'&&x.at>=w.at);
  for(const w of db.items){
   if(w.kind!=='ask'||w.state!=='watching'||w.receiptOnly||t-w.at>NUDGE_AGE||t>w.until)continue;
   if(w.acked==null){if(!w.unreadAt&&w.received!=null&&t-w.received>=UNREAD_MS)put(late,w.key+' '+w.target,w);continue;}
   if(!loadWorker||t-(w.quietCheck||0)<QUIET_EVERY||!stalled(w))continue;
   put(quiet,w.target,w);
  }
  const lines=ws=>ws.map(w=>`- [부탁 ${w.id.slice(0,8)}] 「${(w.note||w.text||'').replace(/\s+/g,' ').slice(0,80)}」`).join('\n');
  const tell=async(key,text,ws,mark,dk)=>{
   try{await wake(key,text,{kind:'notice'},dk+ws.map(w=>w.id.slice(0,8)).join('-'));for(const w of ws)w[mark]=t;}catch{}
  };
  for(let ws of late.values()){
   // 앞 알림을 저장하는 사이 받음이나 결과가 왔으면 뺀다.
   ws=ws.filter(w=>w.state==='watching'&&w.acked==null);if(!ws.length)continue;
   await tell(ws[0].key,`[시그렌 알림] 보낸 지 ${UNREAD_MS/60000}분이 넘었는데 받는 쪽(${ws[0].target})의 「받음」이 아직 없습니다. 다른 일을 하는 중일 수 있습니다.\n${lines(ws)}\n직접 할 수 있고 승인받은 일이면 직접 하고, 아니면 비어 있는 담당자를 찾으세요. 다른 방법으로 끝냈으면 받는 쪽에 「이미 끝남」을 알려 주세요. 대표님께 기다려 달라고 하기 전에 먼저 확인하세요.`,ws,'unreadAt','unread-');
  }
  // 쉬는지는 사람마다 한 번만, 한꺼번에 확인한다.
  await Promise.all([...quiet].map(async([target,ws])=>{
   for(const w of ws)w.quietCheck=t;
   let idle=null;try{idle=await loadWorker(target);}catch{}
   ws=ws.filter(stalled);
   if(!idle||!ws.length)return;
   await tell(target,`[시그렌 알림] 받은 부탁의 결과가 아직 없습니다.\n${lines(ws)}\n끝났으면 결과 첫머리에 해당 [부탁 번호]를 붙여 보고하고, 막혔으면 block/wait로 이유를 적어 주세요. 아직이면 이어서 해 주세요.`,ws,'quietAt','quiet-');
  }));
  return late.size+quiet.size>0;
 }
 const finishReport=(w,r)=>fire(w,`${w.target}의 부탁 결과: ${r.result}${r.why?` · 근거: ${r.why}`:''}${r.ask?` · 물을 것: ${r.ask}`:''}\n(부탁 내용: ${w.text.slice(0,120)})`,r);
 function trim(){
   const cut=now()-7*86400000;
   const keep=x=>x.state==='watching';
   const active=db.items.filter(keep);
   const done=db.items.filter(x=>!keep(x)&&(x.firedAt||x.at)>cut);
   db.items=[...active,...done.sort((a,b)=>a.at-b.at).slice(-5000)].sort((a,b)=>a.at-b.at);
 }
 return {
  async add(b){
   const at=now();
   await L();
   let structured;
   if(b?.kind==='ask'&&b.v!==undefined){
    structured=structuredAsk(b);
    if(structured.error)return structured;
    b={...b,key:b.key??b.src,to:b.to??b.dst,text:structured.text};
   }
   const key=String(b?.key||'');const kind=String(b?.kind||'');
   if(!KEY.test(key))return {error:'invalid_key',status:400};
   let target;
   if(kind==='ack'||kind==='start'){
    const id=String(b?.id||'');const hits=db.items.filter(x=>x.kind==='ask'&&(x.id===id||(id.length>=8&&x.id.startsWith(id))));
    if(hits.length!==1)return {error:'not_found',status:404};
    const a=hits[0];if(a.target!==key)return {error:'not_yours',status:403};
    if(kind==='start'&&(a.receiptOnly||a.state!=='watching'))return {error:'not_active',status:409};
    if(a.state==='watching'){
     a.acked??=now();if(kind==='start')a.startedAt??=now();
     if(a.receiptOnly){a.state='fired';a.firedAt=a.acked;a.result='받음 · 전달 종결';}
     await S();
    }
    return {ok:true,id:a.id,acked:a.acked,...(a.startedAt?{startedAt:a.startedAt}:{})};
   }
   else if(kind==='ask'){target=String(b?.to||'');if(!KEY.test(target)||target===key)return {error:'invalid_to',status:400};if(!String(b?.text||'').trim())return {error:'invalid_text',status:400};}
   else return {error:'invalid_kind',status:400};
   const hours=Math.min(72,Math.max(1,Number(b?.hours)||24));
   const w={id:randomUUID(),key,kind,target,note:String(b?.note||'').slice(0,300),at,until:now()+hours*3600000,state:'watching'};
   if(kind==='ask'){
    if(structured){
     w.msgV1={...structured.msg,src:key,dst:target};
     const existing=db.items.find(x=>x.state==='watching'&&x.key===key&&x.target===target&&
      x.msgV1&&x.text===b.text&&x.file===(b.file||'')&&x.msgV1.re===b.re&&now()-x.at<1800000);
     if(existing)return {ok:true,id:existing.id,duplicate:true};
    }
    if(checkRecipient){
     let exists;
     try{exists=await checkRecipient(target);}catch{exists=null;}
     if(exists===false)return {status:404,error:'recipient_not_found',message:'받는 세션 없음'};
     // 맥이 바빠 목록을 못 읽은 것은 거절하지 않는다. 전달함이 다시 확인하고, 끝내 못 보내면 맡긴 쪽에 알린다.
    }
    w.text=String(b.text).slice(0,3000);w.file=String(b?.file||'').slice(0,300);
    if(!structured&&(b.receiptOnly===true||/(?:^|[.。!\n]\s*)(?:받으면\s*)?[「“]?받음[」”]?만(?: 남기면 돼요| 남겨 주세요(?:, 보고는 필요 없어요)?)?[.!。]?$/u.test(w.text.trim())&&w.text===b.text))w.receiptOnly=true;
    w.outboxId=await send(target,`[부탁 · ${key}에게서] ${w.text}${w.file?`\n자료 위치: ${w.file}`:''}\n\n받았으면 먼저 「받음」을 남겨 주세요: POST /api/agent/watch {"key":"${target}","kind":"ack","id":"${w.id}"}\n${w.receiptOnly?'받음으로 전달 종결. 별도 결과 보고 불필요.':`실제 착수 시 위 요청의 kind를 start로 바꿔 남겨 주세요.\n끝나면 시그렌 3줄 보고를 올리되 결론(result) 맨 앞에 [부탁 ${w.id.slice(0,8)}] 를 붙여 주세요. 그 보고만 부탁한 쪽에 자동으로 전달돼요. 못 하면 보고에 이유를 적어 주세요.${structured?' 구조화 보고는 re에 '+w.id+'를 넣어도 됩니다.':''}`}`,structured?w.id:undefined,{kind:/^\[결정 필요\]/.test(w.text)?'decision':'request',watchId:w.id,from:key,body:w.text,...(w.receiptOnly?{ackOnly:true}:{})});
    if(!w.outboxId)return {error:'send_failed',status:502};
   }
   db.items.push(w);
   trim();
   await S();return {ok:true,id:w.id};
  },
  needed(outboxId){
   if(!outboxId)return true;
   const w=db.items.find(x=>x.kind==='ask'&&x.outboxId===outboxId);
   return !w||w.state==='watching'&&now()<=w.until&&(w.receiptOnly||!savedReport(w));
  },
  async reportSaved(key,r){
   await L();
   for(const w of db.items){
    if(w.kind!=='ask'||w.target!==key||w.state!=='watching'||w.receiptOnly||!matches(w,r))continue;
    await finishReport(w,r);
    // 즉시 전달함 저장이 실패하면 다음 주기에서 기존 보고를 한 번 더 찾아본다.
    if(w.state==='wake_failed'){
     w.state='watching';
     delete w.firedAt;delete w.result;delete w.reportedAt;delete w.completedAt;
    }
    await S();
   }
  },
  async tick(){
   if(ticking)return;ticking=true;
   try{
    await L();let changed=false;
    for(const w of db.items){
     if(w.state!=='watching')continue;
     try{
      if(w.kind==='ask'){
       const delivery=sendState(w.outboxId);
       const st=delivery?.state??delivery;
       // 대기열에 넣은 시각과 지켜보기 주기가 아닌 실제 인계 시각을 쓴다. 구형 응답은 접수 또는 첫 확인 시각.
       if(w.received==null&&st==='sent'){w.received=delivery.doneAt??w.acked??now();changed=true;}
       if(st==='failed'&&!w.acked){w.deliveryUnknown=true;await fire(w,`전달 상태 확인 필요: ${w.target}에게 전달하지 못했거나 수신 여부가 불명확합니다. 확인 전 재배정 금지.`);
        // 실패 안내를 저장하지 못했으면 다음 차례에 다시 알린다.
        if(w.state==='wake_failed'){w.state='watching';delete w.firedAt;delete w.result;}
        changed=true;continue;}
       if(w.receiptOnly){if(now()>w.until){await fire(w,'시간 초과(받음 없음)');changed=true;}continue;}
       const r=savedReport(w);
       if(r){await finishReport(w,r);changed=true;continue;}
      }
     }catch{}
     if(now()>w.until){await fire(w,`${w.target}에게 한 부탁(${w.received?'받음 확인됨':'받음 확인 안 됨'}): 시간 초과(결과 보고 없음)`);changed=true;}
    }
    if(changed)await S();
   }finally{ticking=false;}
   // 상태 조회가 늦어도 결과 전달을 막지 않게 따로 돈다.
   if(!nudging){nudging=true;try{if(await nudgeAll())await S();}finally{nudging=false;}}
  },
  async list(){await L();return db.items.slice(-50);},
  async all(){await L();return db.items;},
 };
}

export function handoffView(items,me){
 const st=w=>w.receiptOnly&&w.acked?'받음 · 종결':w.state==='fired'?(/부탁 결과/.test(w.result||'')?'결과 옴':/시간 초과/.test(w.result||'')?'시간 초과':/전달하지 못/.test(w.result||'')?'전달 실패':'끝남'):w.acked?'받음':w.received?'전달됨 · 받음 대기':'전달 대기';
 const asks=(items||[]).filter(w=>w.kind==='ask');
 const v=w=>({id:w.id,from:w.key,to:w.target,what:String(w.text||'').slice(0,160),file:w.file||null,status:st(w),at:w.at,acked:w.acked||null,...(w.msgV1?{msgV1:w.msgV1}:{})});
 return {out:asks.filter(w=>w.key===me).slice(-10).reverse().map(v),in:asks.filter(w=>w.target===me&&w.state==='watching').reverse().map(v)};
}
