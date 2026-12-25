import {monitorSource} from './monitor.mjs';
import {reportDelta} from '../../shared/protocol/msg-v1.js';
import {readConversation} from './villager-conversation.mjs';
import {randomBytes} from 'node:crypto';
import {LIVE_SECTIONS} from '../../shared/protocol/dict-v1.js';

export function createLiveServices({read,villagerLocal,stage,watches,outbox,reports,villagerDoingCache,villagerDoing,targets,runtime}){
 const live={
  clients:new Set(),timer:null,last:'',lastBody:'',lastAt:0,bootId:randomBytes(4).toString('hex'),seq:0,
  rev:Object.fromEntries(LIVE_SECTIONS.map(name=>[name,0])),secJson:{},patchRing:[],busy:false,
 };
 function lastAsked(id){
  try{
   const asked=(readConversation(id,{})?.messages||[]).findLast(message=>message.role==='user');
   return asked?villagerDoing(asked.text):null;
  }catch{
   return null;
  }
 }
 function villagerRows(recentLimit){
  const villager=monitorSource(villagerLocal(),{recentLimit});
  for(const row of [...(villager.current??[]),...(villager.recent??[])]){
   if(row.id===targets.villager)row.label='실장';
  }
  return villager;
 }
 function fillDoing(row){
  const cached=villagerDoingCache.get(row.id);
  if(cached?.d&&cached.u===row.updatedAt){
   row.doing=cached.d;
   return;
  }
  row.doing=lastAsked(row.id);
  villagerDoingCache.set(row.id,{u:row.updatedAt,d:row.doing});
 }
 async function liveSnapshot(){
  await read().catch(()=>null);
  const talkWatches=await stage('부탁 목록',()=>watches.all()).catch(()=>[]);
  const villager=villagerRows(40);
  for(const row of villager.current||[])fillDoing(row);
  return {at:Date.now(),reports:reports.view(),outbox:outbox.view(talkWatches),work:{villager}};
 }
 const contextSnapshot=()=>({at:Date.now(),reports:reports.view(),work:{villager:villagerRows(25)}});
 const dropClient=client=>{
  live.clients.delete(client);
  if(!live.clients.size&&live.timer){clearInterval(live.timer);live.timer=null;}
 };
 const sseWrite=(client,frame)=>{
  if(client.destroyed||client.writableEnded){dropClient(client);return;}
  try{client.write(frame);}catch{dropClient(client);}
 };
 async function livePush(){
  if(live.busy||!live.clients.size)return;live.busy=true;
  try{
   const snap=await liveSnapshot();
   const patch={};const revPatch={};let changed=false;
   for(const k of LIVE_SECTIONS){
    const s=JSON.stringify(snap[k]??null);
    if(s!==live.secJson[k]){live.secJson[k]=s;live.rev[k]=(live.rev[k]||0)+1;patch[k]=snap[k]??null;revPatch[k]=live.rev[k];changed=true;}
   }
   const hasFull=Boolean(live.lastBody);
   const previous=live.reportRows;
   if(patch.reports)live.reportRows={...patch.reports};
   if(changed||!hasFull){
    live.seq++;live.lastAt=Date.now();
    const fullPayload={bootId:live.bootId,seq:live.seq,rev:{...live.rev},data:snap};
    live.lastBody=JSON.stringify(fullPayload);
    if(!hasFull){
     const frame=`id: ${live.bootId}:${live.seq}\nevent: full\ndata: ${live.lastBody}\n\n`;
     for(const c of live.clients)sseWrite(c,frame);
    }else{
     const frameFor=payload=>`id: ${live.bootId}:${live.seq}\nevent: patch\ndata: ${JSON.stringify({bootId:live.bootId,seq:live.seq,rev:revPatch,...payload})}\n\n`;
     const delta=Boolean(patch.reports&&previous);
     const frame=frameFor(delta?{reportDelta:1,patch:{...patch,reports:reportDelta(previous,patch.reports)}}:{patch});
     let legacy;
     live.patchRing.push({seq:live.seq,frame});if(live.patchRing.length>64)live.patchRing.shift();
     for(const c of live.clients)sseWrite(c,delta&&!c.reportDelta?(legacy??=frameFor({patch})):frame);
    }
   }else{
    for(const c of live.clients)sseWrite(c,': ping\n\n');
   }
  }catch(e){runtime.recordError?.('live',String(e?.message||e).slice(0,120));}
  finally{live.busy=false;}
 }
 return {live,liveSnapshot,contextSnapshot,sseWrite,livePush};
}
