import {readVillagerMonitor} from './monitor.mjs';
import {createRecentPages} from './recent-pages.mjs';
import {createLiveRecent} from './session-recent.mjs';
import {readLiveVillager} from './villager-conversation.mjs';
import {recipientIndex} from './watches.mjs';
import {createStageGuard} from './live-guard.mjs';

const STATUSES=new Set([
 'running','queued','idle','pending','completed','done','failed','error','paused','waiting','blocked','stopped',
 'cancelled','canceled','suspended','interrupted','awaiting_approval','ready','finished','success','active',
 'working','in_progress','waiting_for_approval',
]);

export function createSessionsServices({run,options,opts,tools,targets,runtime,later,getAllowedVillagerIds=null}){
 let result=null,checked=0,pending;
 const villagerDoingCache=new Map();
 const recentSources={
  orders:key=>later.outbox.list(key),reports:key=>later.reports.view()[key],
  readVillager:readLiveVillager,
 };
 const pages=createRecentPages(recentSources);
 const liveRecent=createLiveRecent({...recentSources,pages});
 const validId=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{6,100}$/.test(id);
 const norm=v=>typeof v==='string'?v.toLowerCase().replaceAll('-','_'):null;
 function rows(x){for(const y of [x,x?.result,x?.data,x?.result?.data]){if(Array.isArray(y))return y;for(const k of ['sessions','items','rows'])if(Array.isArray(y?.[k]))return y[k];}throw Error('format');}

 async function query(key,recipientsOnly=false){
  if(opts.queryProvider)return opts.queryProvider(key);
  const allowedIds=getAllowedVillagerIds?getAllowedVillagerIds():null;
  if(opts.emptySessions&&(!allowedIds||allowedIds.size===0)){
   if(recipientsOnly)return {complete:true,ids:new Set(),checkedAt:Date.now()};
   return {listed:new Map(),checkedAt:Date.now(),partial:false};
  }
  if(allowedIds&&allowedIds.size===0){
   if(recipientsOnly)return {complete:true,ids:new Set(),checkedAt:Date.now()};
   return {listed:new Map(),checkedAt:Date.now(),partial:false};
  }
  const [cmd,args]=tools[key];
  try{
   const {stdout}=await run(cmd,args,options);
   const listed=new Map(),now=Date.now(),doc=JSON.parse(stdout.trim());
   if(recipientsOnly){
    const index=recipientIndex(key,rows(doc),doc);
    if(allowedIds)index.ids=new Set([...index.ids].filter(id=>allowedIds.has(id)));
    return index;
   }
   for(const v of rows(doc)){
    if(!v)continue;
    const ids=[v.id,v.sessionId,v.session_id,v.shortId].filter(validId);
    const preferred=ids.find(id=>id===targets[key]||id==='ses_'+targets[key]);
    const id=preferred?targets[key]:ids[0];
    if(!validId(id)||listed.has(id))continue;
    if(allowedIds&&!allowedIds.has(id))continue;
    const raw=norm(v.status??v.state);
    const status=STATUSES.has(raw)?raw:'unknown';
    const date=v.updatedAt??v.lastUpdatedAt??v.lastActiveAt;
    let updatedAt=(typeof date==='string'||typeof date==='number')?new Date(date).valueOf():null;
    if(!Number.isFinite(updatedAt)||updatedAt<946684800000||updatedAt>now+86400000)updatedAt=null;
    listed.set(id,{id,status,updatedAt,label:preferred?'실장':null});
   }
   return {listed,checkedAt:now,partial:doc?.result?.truncated===true||doc?.result?.data?.truncated===true||doc?.truncated===true};
  }catch(e){
   const reason=String(e.stderr??e.message??'').includes('No keychain is available')?'keychain':e.message==='format'?'format':'unavailable';
   return {reason,checkedAt:Date.now()};
  }
 }

 // 걸린 단계의 이름을 상태 확인(recentErrors)에 남긴다
 const stage=createStageGuard({onTimeout:(name,ms)=>runtime.recordError?.('live',`실시간 ${name} 단계가 ${ms/1000}초 안에 끝나지 않아 건너뜀`)});
 function read(){
  if(Date.now()-checked<4000&&result)return Promise.resolve(result);
  if(!pending)pending=stage('세션 목록',async()=>({villager:await query('villager')})).then(x=>{result=x;checked=Date.now();return x;}).finally(()=>{pending=null;});
  return pending;
 }

 let villagerCache;
 let villagerCacheKeys='';
 function villagerLocal(fresh=false){
  if(opts.villagerLocal)return opts.villagerLocal(fresh);
  const allowedIds=getAllowedVillagerIds?getAllowedVillagerIds():null;
  if(allowedIds&&allowedIds.size===0)return {listed:new Map(),checkedAt:Date.now(),partial:false};
  if(opts.emptySessions&&!allowedIds)return {listed:new Map(),checkedAt:Date.now(),partial:false};
  const now=Date.now();
  const keySig=allowedIds?[...allowedIds].sort().join(','):'*';
  if(fresh||!villagerCache||villagerCacheKeys!==keySig||now-villagerCache.checkedAt>=4000){
   const raw=readVillagerMonitor({now,all:true,ownIds:allowedIds});
   if(raw.listed&&allowedIds){
    const filtered=new Map();
    for(const [id,entry] of raw.listed){
     if(allowedIds.has(id))filtered.set(id,entry);
    }
    villagerCache={...raw,listed:filtered};
   }else{
    villagerCache=raw;
   }
   villagerCacheKeys=keySig;
  }
  return villagerCache;
 }
 return {getResult:()=>result,villagerDoingCache,pages,liveRecent,validId,query,stage,read,villagerLocal};
}
