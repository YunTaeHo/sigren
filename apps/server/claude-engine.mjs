import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {existsSync,mkdirSync} from 'node:fs';
import {claudeLogin} from './claude-access.mjs';
import {claudeArguments,claudeEnvironment,failureCode,failureNote,hasUnexpectedTool} from './claude-command.mjs';

const SILENCE_LIMIT=15*60000;
const STOP_GRACE=5000;
const MISSING=/No conversation found/i;

export function connectionError(code){
  return Object.assign(new Error(code),{connectionCode:code});
}

function deferred(){
  let resolve;
  const promise=new Promise(done=>{resolve=done;});
  return {promise,resolve};
}

const blocksOf=message=>Array.isArray(message?.content)?message.content:[];

export function createClaudeEngine({
  ledger,workFolder,resolveCli,toolServerFor=()=>null,prepareText=text=>text,onChange=()=>{},
  spawnProcess=spawn,env=process.env,silenceLimit=SILENCE_LIMIT,stopGrace=STOP_GRACE,access=claudeLogin,
}){
  const runs=new Map();
  let stopping=false;
  mkdirSync(workFolder,{recursive:true,mode:0o700});

  function writeText(run,text){
    const uuid=randomUUID();
    const waiting={text,...deferred()};
    run.waiting.set(uuid,waiting);
    const message={role:'user',content:run.preface+prepareText(text)};
    run.preface='';
    run.child.stdin.write(JSON.stringify({type:'user',message,uuid})+'\n');
    return waiting.promise;
  }

  function recordText(run,stopReason){
    if(!run.text)return;
    ledger.append(run.id,'message',{message:{role:'assistant',content:[{type:'text',text:run.text}],stopReason}});
    if(stopReason==='stop')run.answer=run.text;
    run.text='';
  }

  function recordArrival(run,uuid){
    const waiting=run.waiting.get(uuid);
    if(!waiting)return;
    run.waiting.delete(uuid);
    if(!run.turn){
      run.turn=uuid;
      run.failure='';
      run.answer='';
      ledger.append(run.id,'turnStart',{turnId:uuid});
    }
    ledger.append(run.id,'input',{message:{role:'user',content:waiting.text}});
    waiting.resolve(true);
  }

  function recordAnswer(run,message){
    if(message.model==='<synthetic>')return;
    for(const block of blocksOf(message)){
      if(block.type==='text'&&block.text.trim()){
        recordText(run,'toolUse');
        run.text=block.text;
      }
      if(block.type!=='tool_use')continue;
      recordText(run,'toolUse');
      ledger.append(run.id,'message',{message:{
        role:'assistant',stopReason:'toolUse',content:[{type:'toolCall',id:block.id,name:block.name,arguments:{}}],
      }});
    }
  }

  function recordToolResults(run,message){
    for(const block of blocksOf(message)){
      if(block.type!=='tool_result')continue;
      ledger.append(run.id,'message',{message:{role:'toolResult',toolCallId:block.tool_use_id,isError:Boolean(block.is_error)}});
    }
  }

  function endTurn(run,failure){
    if(run.turn){
      recordText(run,failure?'toolUse':'stop');
      if(failure){
        ledger.append(run.id,'message',{message:{role:'assistant',stopReason:'notice',content:[{type:'text',text:failureNote(failure)}]}});
      }
      ledger.append(run.id,'turnEnd',{turnId:run.turn,reason:failure||'completed'});
      run.turn='';
    }
    run.failure=failure;
    const status=failure==='app_closed'?'interrupted':failure?'failed':'idle';
    ledger.setStatus(run.id,run.waiting.size?'running':status,failure);
  }

  function finishResult(run,result){
    const failed=result.is_error||result.subtype!=='success';
    const detail=[result.result,...(result.errors||[])].filter(Boolean).join('\n');
    if(failed&&MISSING.test(detail)){run.missing=true;return;}
    if(!failed&&!run.text&&run.turn&&!run.answer)run.text=String(result.result||'');
    endTurn(run,failed?run.stopReason||failureCode(detail):'');
    if(run.waiting.size)return;
    run.closing=true;
    run.finished.resolve();
    run.child.stdin.end();
    run.leaving=setTimeout(()=>run.child.kill('SIGKILL'),stopGrace);
    run.leaving.unref?.();
  }

  function block(run,reason){
    run.stopReason=reason;
    run.child.kill('SIGKILL');
  }

  function handle(run,event){
    if(run.stopReason==='claude_new_tool')return;
    if(hasUnexpectedTool(event,run.toolServer)){block(run,'claude_new_tool');return;}
    if(event.parent_tool_use_id)return;
    if(event.type==='system'&&event.subtype==='init')ledger.markStarted(run.id);
    else if(event.type==='user'&&event.isReplay)recordArrival(run,event.uuid);
    else if(event.type==='user')recordToolResults(run,event.message);
    else if(event.type==='assistant')recordAnswer(run,event.message);
    else if(event.type==='result')finishResult(run,event);
    if(event.type!=='system')onChange(run.id);
  }

  function readLines(run,chunk){
    run.buffer+=chunk;
    const lines=run.buffer.split('\n');
    run.buffer=lines.pop();
    for(const line of lines){
      let event;
      try{event=JSON.parse(line);}catch{continue;}
      handle(run,event);
    }
  }

  function interrupt(run,failure){
    run.stopReason=failure;
    run.child.kill('SIGINT');
    setTimeout(()=>run.child.kill('SIGKILL'),STOP_GRACE).unref();
  }

  function watchSilence(run){
    clearTimeout(run.silence);
    run.silence=setTimeout(()=>interrupt(run,'claude_silent'),silenceLimit);
    run.silence.unref?.();
  }

  function restart(run){
    const unsent=[...run.waiting.values()];
    const {first,recent}=ledger.recap(run.id);
    ledger.renew(run.id,randomUUID());
    const preface=`이 대화는 새로 이어졌습니다. 아래는 지금까지의 기록입니다.\n\n${first}\n\n${recent}\n\n여기부터 새로 온 말입니다.\n\n`;
    const next=start(run.id,preface);
    next.finished.promise.then(()=>{run.failure=next.failure;run.answer=next.answer;run.finished.resolve();});
    for(const waiting of unsent)void writeText(next,waiting.text).then(waiting.resolve);
  }

  function closeRun(run,detail){
    if(run.closed)return;
    run.closed=true;
    clearTimeout(run.silence);
    clearTimeout(run.leaving);
    if(runs.get(run.id)===run)runs.delete(run.id);
    if((run.missing||MISSING.test(run.errors))&&!stopping){restart(run);run.ended.resolve();return;}
    if(!run.closing){
      const failure=stopping?'app_closed':run.stopReason||failureCode(run.errors||detail);
      const unsent=run.waiting.size>0;
      for(const waiting of run.waiting.values())waiting.resolve(false);
      run.waiting.clear();
      if(run.turn||unsent||!run.failure)endTurn(run,failure);
    }
    run.finished.resolve();
    run.ended.resolve();
    onChange(run.id);
  }

  function start(id,preface=''){
    if(stopping)throw connectionError('app_closed');
    const cli=resolveCli();
    if(!cli?.exists)throw connectionError('claude_not_installed');
    const session=ledger.get(id);
    if(!session)throw connectionError('conversation_missing');
    if(!existsSync(workFolder))throw connectionError('work_folder_missing');
    const toolServer=toolServerFor(session);
    const args=[...claudeArguments({session,toolServer}),...access.launchArguments];
    const environment=access.environment(claudeEnvironment(cli.path,env));
    const child=spawnProcess(cli.path,args,{cwd:workFolder,env:environment,stdio:['pipe','pipe','pipe']});
    const run={
      id,child,toolServer,preface,buffer:'',errors:'',text:'',answer:'',turn:'',failure:'',stopReason:'',
      waiting:new Map(),closing:false,closed:false,missing:false,finished:deferred(),ended:deferred(),
    };
    runs.set(id,run);
    ledger.setStatus(id,'running');
    child.stdout.setEncoding('utf8');
    child.stdout.on('data',chunk=>{watchSilence(run);readLines(run,chunk);});
    child.stderr.on('data',chunk=>{run.errors=(run.errors+chunk).slice(-2000);});
    child.stdin.on('error',()=>{});
    child.on('error',error=>closeRun(run,String(error?.code||error)));
    child.on('close',code=>closeRun(run,`exit ${code}`));
    watchSilence(run);
    return run;
  }

  async function runFor(id){
    const current=runs.get(id);
    if(current&&!current.closing)return current;
    if(current)await current.ended.promise;
    const other=runs.get(id);
    return other&&!other.closing?other:start(id);
  }

  async function deliver(id,text){
    const run=await runFor(id);
    return {run,arrived:writeText(run,text)};
  }

  async function stop(){
    stopping=true;
    const open=[...runs.values()];
    for(const run of open)run.child.kill('SIGTERM');
    const forced=setTimeout(()=>{for(const run of open)run.child.kill('SIGKILL');},STOP_GRACE);
    await Promise.all(open.map(run=>run.ended.promise));
    clearTimeout(forced);
  }

  return {deliver,stop,ledger,isRunning:id=>runs.has(id)&&!runs.get(id).closing};
}
