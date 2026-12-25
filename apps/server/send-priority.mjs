import {originOf} from './talk-source.mjs';

export const limits=Object.freeze({age:600000,quota:3,long:1800000,unknown:120000,wire:11500});
export const human=m=>originOf(m)==='human';
export const lane=m=>m.mode==='now'?0:human(m)?1:m.ackOnly?3:2;
export function topic(m){
 if(!human(m))return;
 const tag=/^\[(?:대표님 · )?(약속|부탁) ([\w-]+)\]/.exec(m.text);
 if(tag)return tag[1]+':'+tag[2];
 return /^\[보고에 답장 · [^\]\n]+\] 「[^\n]+」(?=\n)/.exec(m.text)?.[0];
}
const rank=(m,t)=>lane(m)<=1?lane(m):Math.max(2,lane(m)-Math.floor(Math.max(0,t-m.at)/limits.age));
export const owed=(m,t)=>lane(m)>0&&t-m.at>=limits.age&&(m.skips||0)>=limits.quota;
// 한 번에 한 세션. 할당량은 실제 인계 성공 시에만 소진한다.
export function firstBatch(rows,t,busy=false){
 return select(rows,t,busy).batch;
}
export function select(rows,t,busy=false,all=rows){
 const sorted=rows.slice().sort((a,b)=>a.at-b.at);
 const due=!busy&&sorted.find(m=>owed(m,t)&&!(m.nextAt>t));
 const head=due||sorted.slice().sort((a,b)=>rank(a,t)-rank(b,t))[0];
 if(!head||busy&&lane(head)!==0)return {batch:[],urgent:false};
 let group=[head];
 const tag=topic(head);
 if(head.direct&&lane(head)===0){
  group=[];
  for(const m of sorted){
   if(lane(m)!==0)continue;
   if(!m.direct)break;
   group.push(m);
  }
 }else if(tag&&lane(head)===0){
  const ordered=all===rows?sorted:all.slice().sort((a,b)=>a.at-b.at);
  group=ordered.slice(0,ordered.indexOf(head)+1).filter(m=>topic(m)===tag);
 }
 else if(lane(head)===3)group=sorted.filter(m=>lane(m)===3&&(!(m.nextAt>t)||m===head));
 let size=0;
 const batch=[];
 for(const m of group){
  size+=240+(human(m)?m.text.length:0);
  if(size>limits.wire&&batch.length)break;
  batch.push(m);
 }
 return {batch,urgent:lane(head)===0,quotaUsed:!!due};
}
// 몫 한 자리를 썼으면 같은 세션의 남은 줄 전체가 다시 세 건을 기다린다.
// 실제 인계와 화면의 예상 순서가 같은 규칙을 쓴다.
export function advanceQueue(rows,batch,quotaUsed){
 const highest=Math.min(...batch.map(lane));
 for(const m of rows){
  if(m.state!=='waiting')continue;
  if(quotaUsed)m.skips=0;
  else if(highest<lane(m))m.skips=(m.skips||0)+1;
 }
}
export function positions(rows,t){
 const meta=new Map(),byKey=new Map();
 for(const m of rows)if(m.state==='waiting'){
  if(!byKey.has(m.key))byKey.set(m.key,[]);
  byKey.get(m.key).push({...m});
 }
 for(let queue of byKey.values()){
  let pos=0;
  while(queue.length){
   const {batch:group,urgent,quotaUsed}=select(queue,t);
   for(const m of group)meta.set(m.id,{queuePosition:++pos,longWait:human(m)&&t-m.at>=limits.long,
    queueReason:m.nextAt>t?'전달 재시도 대기':urgent?'지금 보내기':owed(m,t)?'오래 기다려 우선 전달':m.unknownAt!=null||m.senderUnknownAt!=null?'상대 상태 확인 중':'하던 일이 끝나면 전달'});
   const picked=new Set(group);
   queue=queue.filter(m=>!picked.has(m));
   advanceQueue(queue,group,quotaUsed);
  }
 }
 return meta;
}
