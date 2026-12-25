import {join} from 'node:path';
import {createJsonStore} from './json-store.mjs';
import {FIRST_TASKS} from '../../shared/game-rules/onboarding.js';

export const ARRIVAL_WAIT=120000;
const NOT_SENT=new Set(['staff_busy','claude_not_installed','invalid']);
const STOPPED=new Set(['failed','interrupted']);
const EMPTY={known:false,later:false,finished:false,task:null};

export async function createOnboarding({runtimeDir,ownerStore,personalConnect,readReply,sendChecks,toolCheck,readStop=()=>null,now=Date.now}){
  const store=createJsonStore({file:join(runtimeDir,'onboarding.json'),initial:EMPTY,mode:0o600});
  const owner=await ownerStore.load();
  const alreadyUsing=Boolean(owner.configured&&owner.teamHeads?.staff);
  if(!(await store.load()).known)await store.update(draft=>{draft.known=true;draft.finished=alreadyUsing;});
  let sending=null;

  async function attempt(work,fallback){
    try{return await work();}catch{return fallback;}
  }

  async function arrivedOf(task){
    if(!task||task.arrived)return Boolean(task);
    const example=FIRST_TASKS.find(item=>item.id===task.id);
    const arrived=await attempt(()=>{
      const checks=sendChecks(task.staffId);
      if(checks.latestSequence(task.staffId)===null)return null;
      return checks.wasSaved(task.staffId,task.baselineSeq,example.text);
    },null);
    if(arrived)await store.update(draft=>{if(draft.task?.sentAt===task.sentAt)draft.task.arrived=true;});
    return arrived;
  }

  async function answerOf(task,staffId){
    if(!task||!staffId||task.staffId!==staffId)return '';
    if(task.answer)return task.answer;
    const reply=await attempt(()=>readReply(staffId,task.baselineSeq,{finalOnly:true}),null);
    const answer=String(reply?.text||'').trim();
    if(answer)await store.update(draft=>{if(draft.task?.sentAt===task.sentAt)draft.task.answer=answer;});
    return answer;
  }

  async function state(){
    const [saved,profile]=await Promise.all([store.load(),ownerStore.load()]);
    const staffId=profile.teamHeads?.staff||'';
    const task=saved.task?.staffId===staffId?saved.task:null;
    const answer=await answerOf(task,staffId);
    const arrived=answer?true:await arrivedOf(task);
    const stopped=arrived&&!answer?stopOf(task):'';
    return {
      later:saved.later,finished:Boolean(saved.finished&&staffId),named:profile.configured,connected:Boolean(staffId),
      suggestedName:profile.configured?'':await toolCheck.suggestedName(),
      task:task?{
        id:task.id,answer,confirmed:Boolean(task.confirmed),arrived:Boolean(arrived),
        failure:arrived?stopped:task.failure||'',slow:isLate(task),...(stopped?{stopped:true}:{}),
      }:null,
    };
  }

  function stopOf(task){
    const found=readStop(task.staffId);
    return found&&STOPPED.has(found.status)?found.failure||'claude_failed':'';
  }

  function isLate(task){
    return now()-task.sentAt>=ARRIVAL_WAIT;
  }

  async function blockedBy(task){
    const arrived=await arrivedOf(task);
    if(arrived&&!stopOf(task))return {ok:true,duplicate:true};
    if(arrived)return null;
    if(!isLate(task))return {ok:false,error:'task_unconfirmed',status:409};
    if(arrived===null)return {ok:false,error:'task_unreadable',status:409};
    return null;
  }

  async function deliver(task,text){
    await store.update(draft=>{draft.task=task;});
    const sent=await attempt(()=>personalConnect.sendToSession({sessionId:task.staffId,text,requireIdle:true}),{ok:false,error:'send_failed'});
    if(NOT_SENT.has(sent.error)){
      await store.update(draft=>{draft.task=null;});
      return sent;
    }
    await store.update(draft=>{
      draft.task.arrived=sent.ok&&sent.deliveryStatus==='saved';
      draft.task.failure=sent.ok?'':sent.error;
    });
    return {ok:true};
  }

  async function send(id){
    const example=FIRST_TASKS.find(item=>item.id===id);
    if(!example)return {ok:false,error:'invalid',status:400};
    const staffId=(await ownerStore.load()).teamHeads?.staff||'';
    if(!staffId)return {ok:false,error:'staff_not_connected',status:409};
    const existing=(await store.load()).task;
    const blocked=existing?.staffId===staffId?await blockedBy(existing):null;
    if(blocked)return blocked;
    const baselineSeq=await attempt(()=>sendChecks(staffId).latestSequence(staffId),null);
    if(baselineSeq===null)return {ok:false,error:'send_failed',status:502};
    return deliver({id,staffId,sentAt:now(),baselineSeq,answer:'',confirmed:false,arrived:false},example.text);
  }

  function startTask(id){
    sending??=send(id).finally(()=>{sending=null;});
    return sending;
  }

  async function mark(change){
    if(change==='confirm'){
      const current=await state();
      if(!current.task?.answer)return {ok:false,error:'no_answer',status:409};
      await store.update(draft=>{draft.task.confirmed=true;});
      return {ok:true};
    }
    if(!['later','resume','finish'].includes(change))return {ok:false,error:'invalid',status:400};
    await store.update(draft=>{
      draft.later=change==='later';
      if(change==='finish')draft.finished=true;
    });
    return {ok:true};
  }

  return {state,startTask,mark};
}
