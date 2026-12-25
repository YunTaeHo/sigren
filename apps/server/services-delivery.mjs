import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {formatVillager,legacyVillager} from './villager-message.mjs';
import {createConversationSender} from './villager-conversation-send.mjs';
import {lastSequence,hasArrived} from './session-work.mjs';
import {sendChecksFor} from './villager-conversation.mjs';
import {batchWire} from './delivery-document.mjs';
import {createOutbox} from './outbox.mjs';
import {PRESETS,presetMessage} from './team-context.mjs';

const UUID=/^[a-f0-9-]{36}$/i;
const summary=message=>String(message.label||message.text||message.preset||'').slice(0,60);

export async function createDeliveryServices({opts,sessionWork,runtimeDir,targets,pingMac,run,tools,villagerLocal,query,later}){
  const senders=new Map();

  async function statusOf(id){
    const local=villagerLocal();
    if(!local.reason&&local.listed?.get(id))return local.listed.get(id).status;
    const state=await query('villager');
    return state.reason||state.listed?.get(id)?.status;
  }

  function senderFor(id){
    if(!senders.has(id)){
      const {latestSequence,wasSaved}=sendChecksFor(id);
      senders.set(id,createConversationSender({cli:tools.villager[0],target:id,run,latestSequence,wasSaved,getState:statusOf}));
    }
    return senders.get(id);
  }

  function envelope(message,batch){
    const urgent=message.mode==='now';
    if(message.documentKind){
      const phase=urgent?sessionWork(message.key)?.steps?.findLast(step=>step.state==='running')?.title:null;
      return batchWire(batch,urgent,phase);
    }
    const text=PRESETS.find(preset=>preset.id===message.preset)?.text||message.text;
    const villager={body:text,...(message.villager||legacyVillager(message))};
    return formatVillager(presetMessage(text,{key:message.key}),villager);
  }

  async function deliver(message,batch){
    const split=message.key.indexOf(':');
    if(message.key.slice(0,split)!=='villager')return {status:'rejected'};
    const outcome=await senderFor(message.key.slice(split+1))({
      id:UUID.test(message.id)?message.id:randomUUID(),
      text:envelope(message,batch),
      now:message.mode==='now',idleOnly:message.mode!=='now',fallback:message.fallback,
    });
    return outcome.status==='unavailable'?{status:'lookup_failed'}:outcome;
  }

  const outbox=createOutbox({
    file:join(runtimeDir,'outbox.json'),
    autoRetry:opts.autoStartTimers!==false,
    turnOf:key=>sessionWork.turn(key),
    needed:message=>later.watches.needed?.(message.id)!==false,
    mark:message=>lastSequence(message.key),
    arrived:message=>hasArrived(message.key,message.id,message.since),
    onChange:()=>{
      try{
        later.live.last='';
        setImmediate(()=>later.livePush().catch(()=>{}));
      }catch{}
    },
    onFail:message=>{
      const who=message.key==='villager:'+targets.villager?'실장':message.key;
      pingMac('시그렌 · 말 전달 실패',`${who}에게 못 보냈어요: ${summary(message)} · 마을에서 다시 보내기`);
    },
    deliver,
  });
  await outbox.load();
  return {outbox};
}
