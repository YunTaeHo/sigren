import {randomUUID} from 'node:crypto';
import {connectionError} from './claude-engine.mjs';
import {isClaudeConversation} from './conversation-source.mjs';

export const CLAUDE_COMMAND='sigren-claude';
const ACTIONS=new Set(['resume','steer','queue','delete']);
export const ARRIVAL_WAIT=8000;
const DEFAULT_WAIT=30000;

export function readRequest(args=[]){
  const split=args.indexOf('--');
  const options=split<0?args:args.slice(0,split);
  const rest=split<0?[]:args.slice(split+1);
  const valueOf=name=>options.includes(name)?options[options.indexOf(name)+1]:'';
  const seconds=/^(\d+)s$/.exec(valueOf('--timeout'));
  const waitMs=seconds?Number(seconds[1])*1000:DEFAULT_WAIT;
  if(options[0]==='session'&&options[1]==='list')return {action:'list'};
  if(options[0]==='session'&&ACTIONS.has(options[1]))return {action:options[1],id:rest[0]||'',text:rest[1]||'',waitMs};
  if(options.includes('--title'))return {action:'create',title:valueOf('--title'),text:rest[0]??args.at(-1),waitMs};
  return {action:'other'};
}

export function within(promise,waitMs){
  let timer;
  const late=new Promise(resolve=>{timer=setTimeout(resolve,waitMs,'late');});
  return Promise.race([promise,late]).finally(()=>clearTimeout(timer));
}

const answerWith=value=>({stdout:JSON.stringify(value),stderr:''});

export function createConversationRun({run,engine}){
  const {ledger}=engine;

  async function create({title,text,waitMs}){
    const id=randomUUID();
    ledger.add({id,title});
    let delivery;
    try{
      delivery=await engine.deliver(id,text);
      await within(delivery.run.finished.promise,waitMs);
    }catch(error){
      ledger.remove(id);
      throw error;
    }
    const {failure,answer}=delivery.run;
    if(failure&&!answer){
      await delivery.run.ended.promise;
      ledger.remove(id);
      throw connectionError(failure);
    }
    return answerWith({session:{id,status:ledger.get(id).status},outcome:answer?'completed':'running',answer});
  }

  async function resume({id,text,waitMs}){
    const {run:current,arrived}=await engine.deliver(id,text);
    await within(current.finished.promise,waitMs);
    if(current.failure)throw Object.assign(connectionError(current.failure),{arrival:arrived});
    const outcome=current.answer?'completed':'running';
    return {...answerWith({session:{id,status:ledger.get(id).status},outcome,answer:current.answer}),arrival:arrived};
  }

  async function steer({id,text}){
    const {arrived}=await engine.deliver(id,text);
    if(await within(arrived,ARRIVAL_WAIT)!==true)throw connectionError('claude_unreachable');
    return answerWith({session:{id},status:'accepted'});
  }

  async function queue({id,text}){
    if(engine.isRunning(id))throw connectionError('claude_busy');
    return steer({id,text});
  }

  async function remove({id}){
    if(engine.isRunning(id))throw connectionError('claude_busy');
    ledger.remove(id);
    return answerWith({session:{id},status:'deleted'});
  }

  const ownSessions=()=>ledger.list().map(row=>({
    id:row.id,title:row.title,status:row.status,
    createdAt:new Date(row.created_at*1000).toISOString(),updatedAt:new Date(row.updated_at*1000).toISOString(),
  }));

  const actions={resume,steer,queue,delete:remove};

  return async function conversationRun(command,args,options){
    if(command!==CLAUDE_COMMAND)return run(command,args,options);
    const request=readRequest(args);
    if(request.action==='list')return answerWith({sessions:ownSessions()});
    if(request.action==='create')return create(request);
    if(isClaudeConversation(request.id)&&actions[request.action])return actions[request.action](request);
    throw connectionError('conversation_missing');
  };
}
