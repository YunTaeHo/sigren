import {DatabaseSync} from 'node:sqlite';
import {conversationFolder} from './conversation-source.mjs';
import {join} from 'node:path';
import {containsSecret} from '../../shared/protocol/msg-v1.js';

const STEPS=8,FIRST=600;
const parse=v=>{try{return JSON.parse(v);}catch{return null;}};
const line=(v,max=80)=>{
  const text=typeof v==='string'?v.replace(/\s+/g,' ').trim():'';
  return text&&!containsSecret(text)?text.slice(0,max):'';
};

export function toolLabel(name,command){
  const n=String(name||'').toLowerCase();
  if(/^(bash|shell|execute|exec_command)$/.test(n)){
    const c=typeof command==='string'?command:'';
    if(/\b(?:node --test|npm (?:run )?test|pnpm (?:run )?test|vitest|pytest)\b/.test(c))return '시험 돌리기';
    if(/\b(?:vite build|(?:npm|pnpm) run build)\b/.test(c))return '빌드하기';
    if(/\bgit\b/.test(c))return '변경 내역 다루기';
    if(/^\s*(?:rg|grep|ls|find|cat|sed|head|tail)\b/.test(c))return '파일 살펴보기';
    return '명령 실행';
  }
  if(/web|search_web/.test(n))return '웹에서 찾기';
  if(/chrome|browser|computer|cua|^repl$/.test(n))return '브라우저 다루기';
  if(/todo|update_steps|update_plan|plan_mode/.test(n))return '할 일 정리';
  if(/agent|message/.test(n))return '다른 AI와 일하기';
  if(/edit|write|patch/.test(n))return '파일 고치기';
  if(/read|search|grep|glob|list/.test(n))return '파일 살펴보기';
  return '도구 사용';
}

const planState=v=>/^(completed|done)$/.test(v)?'done':/^(in_progress|running|active)$/.test(v)?'running':/^cancel/.test(v)?'cancelled':'pending';
export function foldPlan(old,input){
  const rows=[input?.todos,input?.steps,input?.plan].find(Array.isArray);
  if(!rows)return old;
  const next=new Map(input.merge===false||!input.todos?[]:old.map(x=>[x.id,x]));
  rows.forEach((x,i)=>{
    const id=String(x?.id??i);
    const title=line(x?.content??x?.step??x?.title)||next.get(id)?.title;
    if(title)next.set(id,{id,title,state:planState(x.status??x.state)});
  });
  return [...next.values()].slice(0,30);
}
const fresh=turn=>({turn,steps:new Map(),plan:[],seen:turn?.seq??0});
const view=s=>({running:true,turnId:s.turn.id,startedAt:s.turn.at,total:s.steps.size,
  steps:[...s.steps.values()].slice(-STEPS),plan:s.plan.filter(x=>x.state!=='cancelled')});

// 기록은 뒤에만 붙는다. 처음 한 번만 넓게 읽고 그 뒤에는 새로 생긴 줄만 읽는다.
export function villagerWork(db,id,old){
  const last=db.prepare('SELECT max(seq) seq FROM talk_events WHERE session=?').get(id)?.seq??0;
  let s=old&&old.last<=last?old:{...fresh(null),last:0};
  if(s.last===last)return s;
  const mark=db.prepare(`SELECT seq,at,kind,json_extract(body,'$.turnId') id FROM talk_events
    WHERE session=? AND seq>? AND kind IN ('turnStart','turnEnd') ORDER BY seq DESC LIMIT 1`).get(id,s.last);
  if(mark)s=fresh(mark.kind==='turnStart'?mark:null);
  s.last=last;
  if(!s.turn)return s;
  const rows=db.prepare(`SELECT seq,at,json_extract(body,'$.message.role') role,
      json_extract(body,'$.message.toolCallId') call,json_extract(body,'$.message.isError') failed,
      CASE WHEN json_extract(body,'$.message.role')='assistant' THEN json_extract(body,'$.message.content') END content
    FROM talk_events WHERE session=? AND seq>? AND seq<=? AND kind='message' ORDER BY seq DESC LIMIT ${FIRST}`)
    .all(id,s.seen,last).reverse();
  for(const row of rows){
    if(row.role==='toolResult'){
      const step=s.steps.get(row.call);
      if(step){step.state=row.failed?'failed':'done';step.ms=Math.max(0,row.at-step.at);}
      continue;
    }
    const content=parse(row.content);
    for(const x of Array.isArray(content)?content:[]){
      if(x?.type!=='toolCall')continue;
      const args=typeof x.arguments==='string'?parse(x.arguments):x.arguments;
      if(/todo/i.test(x.name)){s.plan=foldPlan(s.plan,args);continue;}
      s.steps.set(x.id,{id:String(x.id),title:line(args?.title)||toolLabel(x.name,args?.command),state:'running',at:row.at});
    }
  }
  s.seen=last;
  return s;
}

function orcaTurn(db,id){
  const t=db.prepare(`SELECT epoch,sequence seq,item_id id,json_extract(payload_json,'$.body.state') state,
      json_extract(payload_json,'$.body.startedAt') started,json_extract(payload_json,'$.observedAt') seen
    FROM journal_items WHERE session_id=? AND kind='turn' AND turn_marker=1 AND hidden=0 AND root=1
    ORDER BY sequence DESC,sequence_index DESC LIMIT 1`).get(id);
  return t?.state==='running'?{...t,at:t.started??t.seen}:null;
}
// 오르카는 끝난 단계의 같은 줄을 고쳐 쓴다. 아직 진행 중이던 단계부터 다시 읽는다.
export function orcaWork(db,id,old,turnOnly=false){
  const turn=orcaTurn(db,id);
  if(!turn||turnOnly)return {...fresh(turn)};
  const s=old?.turn?.id===turn.id&&old.turn.epoch===turn.epoch?old:fresh(turn);
  const rows=db.prepare(`SELECT sequence seq,item_id id,json_extract(payload_json,'$.body.name') name,
      json_extract(payload_json,'$.body.state') state,json_extract(payload_json,'$.body.durationMs') ms,
      json_extract(payload_json,'$.observedAt') at,json_extract(payload_json,'$.body.input') input
    FROM journal_items WHERE session_id=? AND epoch=? AND kind='tool-call' AND hidden=0 AND root=1 AND sequence>?
    ORDER BY sequence DESC,sequence_index DESC LIMIT ${FIRST}`).all(id,turn.epoch,s.seen).reverse();
  let open=Infinity;
  for(const row of rows){
    const input=parse(row.input);
    const state=row.state==='completed'?'done':/^(failed|error|interrupted|cancel)/.test(row.state)?'failed':'running';
    if(state==='running')open=Math.min(open,row.seq);
    s.seen=Math.max(s.seen,row.seq);
    if(/todo|update_steps|update_plan/i.test(row.name)){s.plan=foldPlan(s.plan,input);continue;}
    s.steps.set(row.id,{id:row.id,title:line(input?.description&&!/web/i.test(row.name)?input.description:'')||toolLabel(row.name,input?.command),
      state,at:row.at,...(Number.isFinite(row.ms)?{ms:row.ms}:{})});
  }
  if(open<Infinity)s.seen=open-1;
  return s;
}

function openDb(file,use){
  const db=new DatabaseSync(file,{readOnly:true});
  try{return use(db);}finally{db.close();}
}
const split=key=>[key.startsWith('orca:'),key.slice(key.indexOf(':')+1)];
let ownSessions=null;
export function setOwnSessionsForWork(resolver){ownSessions=typeof resolver==='function'?resolver:null;}
function readFiles(key,old,turnOnly){
  const [orca,id]=split(key);
  if(orca)return fresh(null);
  const open=openDb(join(conversationFolder(),'state.db'),db=>!!db.prepare(`SELECT 1 FROM sessions
    WHERE id=? AND incognito=0 AND (ephemeral=0 OR ?=1) AND archived_at IS NULL`).get(id,Number(Boolean(ownSessions?.().has(id)))));
  return open?openDb(join(conversationFolder(),'talk.sqlite'),db=>villagerWork(db,id,old)):fresh(null);
}

export function createWorkReader({read=readFiles,ended=()=>null,now=Date.now}={}){
  const cache=new Map();
  const check=(key,value)=>value.running&&ended(key)>value.startedAt+10000?{running:false}:value;
  function work(key){
    const hit=cache.get(key);
    if(hit&&now()-hit.at<700)return hit.value;
    let state=null,value;
    try{state=read(key,hit?.state);value=check(key,state.turn?view(state):{running:false});}
    catch{value={running:false,error:'unavailable'};}
    cache.delete(key);cache.set(key,{at:now(),state,value});
    if(cache.size>64)cache.delete(cache.keys().next().value);
    return value;
  }
  // 전달 판단용. 단계 목록 없이 지금 차례만 바로 읽는다.
  work.turn=key=>{
    if(key.startsWith('villager:')){cache.has(key)&&(cache.get(key).at=0);return work(key);}
    try{const {turn}=read(key,null,true);return check(key,turn?{running:true,turnId:turn.id,startedAt:turn.at}:{running:false});}
    catch{return {running:false,error:'unavailable'};}
  };
  return work;
}

// 보내는 방법을 고르지 않은 말(새로고침 전 화면)도 일하는 중이면 시그렌이 붙잡아 둔다.
// 각 앱의 대기열로 넘어가면 시그렌에서 고치거나 지울 수 없다.
export const orderMode=(mode,held,turn)=>mode||(held||turn.running?'hold':undefined);

// 순서 대기: 맡길 때 하던 차례가 끝났는지. 확인하지 못하면 보내지 않고 기다린다.
export function holdReady(m,turn){
  if(turn.error)return false;
  if(!turn.running)return true;
  if(m.turn==null){m.turn=turn.turnId;return false;}
  return m.turn!==turn.turnId;
}

// 전달문에 든 고유 번호가 받는 쪽 기록에 실제로 남았는지만 본다. 본문은 꺼내지 않는다.
export function lastSequence(key){
  const [orca,id]=split(key);
  if(orca)return 0;
  const latest='SELECT coalesce(max(seq),0) seq FROM talk_events WHERE session=?';
  return openDb(join(conversationFolder(),'talk.sqlite'),db=>db.prepare(latest).get(id)?.seq??0);
}
export function hasArrived(key,deliveryId,since){
  const [orca,id]=split(key);
  if(orca)return false;
  return openDb(join(conversationFolder(),'talk.sqlite'),db=>!!db.prepare(`SELECT 1 FROM talk_events WHERE session=? AND seq>?
      AND kind='input' AND instr(body,?)>0 LIMIT 1`).get(id,since,deliveryId));
}
