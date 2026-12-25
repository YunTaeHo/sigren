import {join} from 'node:path';
import {createWatches,createRecipientCheck} from './watches.mjs';

const RESTING=['idle','completed','done'];
const UNSENT=['waiting','sending','checking'];

export async function createWatchServices({opts,runtimeDir,query,outbox,reports}){
  async function loadWorker(key){
    const [provider,id]=key.split(':');
    const info=await query(provider);
    const status=(info.listed?.get(id)||info.listed?.get('ses_'+id))?.status;
    if(info.reason||!RESTING.includes(status))return null;
    return outbox.list().some(item=>item.key===key&&UNSENT.includes(item.state))?null:{slots:1};
  }

  async function wake(key,text,villager,dedupKey){
    const item=await outbox.add({key,text,villager,dedupKey,label:text.slice(0,80)});
    if(villager?.kind==='result'&&!item.duplicate&&opts.autoStartTimers!==false){
      setImmediate(()=>outbox.tick(key).catch(()=>{}));
    }
  }

  const watches=opts.watches??createWatches({
    file:join(runtimeDir,'watches.json'),
    log:message=>console.log(message),
    checkRecipient:createRecipientCheck(provider=>query(provider,true)),
    loadWorker,
    wake,
    send:async(key,text,dedupKey,villager)=>(await outbox.add({key,text,dedupKey,villager,label:text.slice(0,80)}))?.id||null,
    sendState:id=>outbox.list().find(item=>item.id===id)??null,
    reportOf:key=>reports.view()[key]||null,
  });
  await watches.all?.();
  if(opts.autoStartTimers!==false){
    const runWatches=()=>watches.tick().catch(()=>{});
    setTimeout(runWatches,20000).unref?.();
    setInterval(runWatches,60000).unref?.();
    const runOutbox=()=>outbox.tick().catch(()=>{});
    setTimeout(runOutbox,4000).unref?.();
    setInterval(runOutbox,10000).unref?.();
  }
  return {watches};
}
