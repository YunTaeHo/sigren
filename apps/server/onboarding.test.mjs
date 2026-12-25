import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {ARRIVAL_WAIT,createOnboarding} from './onboarding.mjs';
import {createOnboardingRoutes} from './routes-onboarding.mjs';
import {createOwnerStore} from './owner-profile.mjs';
import {readFileSync} from 'node:fs';
import {DEFAULT_CLI_TIMEOUT_SEC} from './personal-connect.mjs';
import {createToolCheck} from './tool-check.mjs';
import {currentStep} from '../../shared/game-rules/onboarding.js';

const STAFF='staff_session_1';

async function fixture(context,{staff=true}={}){
  const runtimeDir=await mkdtemp(join(tmpdir(),'sigren-onboarding-'));
  context.after(()=>rm(runtimeDir,{recursive:true,force:true}));
  const ownerStore=createOwnerStore(runtimeDir);
  const sent=[];
  const replies={text:''};
  const delivery={result:{ok:true},arrived:true,readable:true};
  const clock={now:1000};
  const personalConnect={sendToSession:async order=>{
    sent.push(order);
    if(delivery.result instanceof Error)throw delivery.result;
    return delivery.result;
  }};
  const sendChecks=()=>({latestSequence:()=>delivery.readable?7:null,wasSaved:()=>delivery.arrived});
  const readReply=(id,after)=>{
    if(replies.broken)throw new Error('db locked');
    return replies.text?{seq:after+1,text:replies.text}:null;
  };
  const toolCheck={suggestedName:async()=>'민지'};
  const open=()=>createOnboarding({runtimeDir,ownerStore,personalConnect,readReply,sendChecks,toolCheck,now:()=>clock.now});
  const onboarding=await open();
  if(staff)await ownerStore.save({name:'민지',configured:true,teamHeads:{staff:STAFF}});
  return {ownerStore,onboarding,open,sent,replies,delivery,clock};
}

test('처음 켜면 이름을 제안하고 아직 끝나지 않은 상태로 시작한다',async context=>{
  const {onboarding}=await fixture(context,{staff:false});
  const state=await onboarding.state();
  assert.deepEqual(state,{later:false,finished:false,named:false,connected:false,suggestedName:'민지',task:null});
});

test('이미 이름과 실장이 있던 사람에게는 처음 안내를 띄우지 않는다',async context=>{
  const runtimeDir=await mkdtemp(join(tmpdir(),'sigren-onboarding-used-'));
  context.after(()=>rm(runtimeDir,{recursive:true,force:true}));
  const ownerStore=createOwnerStore(runtimeDir);
  await ownerStore.save({name:'민지',configured:true,teamHeads:{staff:STAFF}});
  const onboarding=await createOnboarding({runtimeDir,ownerStore,personalConnect:{},readReply:()=>null,toolCheck:{}});
  assert.equal((await onboarding.state()).finished,true);
});

test('첫 일은 두 번 눌러도 한 번만 보내고 답이 온 뒤에만 확인할 수 있다',async context=>{
  const {onboarding,sent,replies}=await fixture(context);
  await Promise.all([onboarding.startTask('plan'),onboarding.startTask('plan')]);
  await onboarding.startTask('write');
  assert.equal(sent.length,1);
  assert.equal(sent[0].requireIdle,true);
  assert.equal((await onboarding.mark('confirm')).error,'no_answer');
  replies.text='오늘 꼭 끝낼 일은 무엇인가요?';
  assert.equal((await onboarding.state()).task.answer,replies.text);
  assert.equal((await onboarding.mark('confirm')).ok,true);
  assert.equal((await onboarding.state()).task.confirmed,true);
});

test('앱을 껐다 켜도 이어지고 실장이 바뀌면 첫 일을 다시 맡긴다',async context=>{
  const {onboarding,open,ownerStore}=await fixture(context);
  await onboarding.startTask('plan');
  await onboarding.mark('later');
  const reopened=await open();
  const state=await reopened.state();
  assert.equal(state.later,true);
  assert.equal(state.finished,false);
  assert.equal(state.task.id,'plan');
  await ownerStore.save({teamHeads:{staff:'staff_session_2'}});
  assert.equal((await reopened.state()).task,null);
});

test('실장이 없거나 모르는 일이면 아무것도 보내지 않는다',async context=>{
  const {onboarding,sent}=await fixture(context,{staff:false});
  assert.equal((await onboarding.startTask('plan')).error,'staff_not_connected');
  assert.equal((await onboarding.startTask('없는 일')).error,'invalid');
  assert.equal(sent.length,0);
});

test('단계는 이름, 연결 확인, 실장, 첫 일 순서로 넘어간다',()=>{
  assert.equal(currentStep({}),'name');
  assert.equal(currentStep({named:true}),'tools');
  assert.equal(currentStep({named:true,ready:true}),'staff');
  assert.equal(currentStep({named:true,connected:true}),'task');
  assert.equal(currentStep({named:true,connected:true,task:{confirmed:true}}),'done');
});

test('다른 사이트에서 온 쓰기와 화면 밖 읽기는 막는다',async()=>{
  let started=0;
  const handle=createOnboardingRoutes({
    json:(res,body,status=200)=>({status,body}),readJsonBody:async()=>({body:{id:'plan'}}),
    onboarding:{startTask:async()=>{started+=1;return {ok:true};},state:async()=>({})},toolCheck:{},
  });
  const call=(change={})=>handle({
    req:{method:'POST',headers:{'x-sigren-action':'onboarding'}},res:{},pathname:'/api/onboarding/task',office:true,
    sameOriginWrite:()=>true,...change,
  });
  assert.equal((await call({sameOriginWrite:()=>false})).status,403);
  assert.equal((await call({office:false})).status,403);
  assert.equal((await call({req:{method:'POST',headers:{}}})).status,403);
  assert.equal(started,0);
  assert.equal((await call()).status,200);
  assert.equal(await call({pathname:'/api/other'}),false);
});

test('첫 일이 전해졌는지 모르면 도착 기록을 보고 2분 안에는 다시 보내지 않는다',async context=>{
  const {onboarding,open,sent,delivery,clock}=await fixture(context);
  delivery.result=new Error('socket hang up');
  delivery.arrived=false;
  await onboarding.startTask('plan');
  assert.equal((await onboarding.startTask('plan')).error,'task_unconfirmed');
  const reopened=await open();
  assert.equal((await reopened.startTask('plan')).error,'task_unconfirmed');
  clock.now+=ARRIVAL_WAIT;
  delivery.arrived=true;
  assert.equal((await reopened.startTask('plan')).duplicate,true);
  assert.equal(sent.length,1);
});

test('2분이 지나도 도착 기록이 없을 때만 다시 맡기고 기록을 못 읽으면 멈춘다',async context=>{
  const {onboarding,sent,delivery,clock}=await fixture(context);
  delivery.arrived=false;
  await onboarding.startTask('plan');
  clock.now+=ARRIVAL_WAIT;
  delivery.readable=false;
  assert.equal((await onboarding.startTask('plan')).error,'task_unreadable');
  delivery.readable=true;
  const {slow,arrived}=(await onboarding.state()).task;
  assert.deepEqual({slow,arrived},{slow:true,arrived:false});
  assert.equal((await onboarding.startTask('plan')).ok,true);
  assert.equal(sent.length,2);
});

test('실장이 바빠서 보내지 않았으면 기다리지 않고 다시 맡길 수 있다',async context=>{
  const {onboarding,delivery}=await fixture(context);
  delivery.result={ok:false,error:'staff_busy',status:409};
  assert.equal((await onboarding.startTask('plan')).error,'staff_busy');
  assert.equal((await onboarding.state()).task,null);
  delivery.result={ok:true};
  assert.equal((await onboarding.startTask('plan')).ok,true);
});

test('답을 읽다 오류가 나도 상태를 돌려주고 다음에 다시 읽는다',async context=>{
  const {onboarding,replies}=await fixture(context);
  await onboarding.startTask('plan');
  replies.broken=true;
  assert.equal((await onboarding.state()).task.answer,'');
  replies.broken=false;
  replies.text='답';
  assert.equal((await onboarding.state()).task.answer,'답');
});

test('끝낸 뒤 실장 대화가 사라지면 처음 안내를 다시 띄운다',async context=>{
  const {onboarding,ownerStore}=await fixture(context);
  await onboarding.mark('finish');
  assert.equal((await onboarding.state()).finished,true);
  await ownerStore.save({teamHeads:{}});
  assert.equal((await onboarding.state()).finished,false);
});

test('주소 처리 중 오류가 나도 서버를 멈추지 않고 실패로 답한다',async()=>{
  const handle=createOnboardingRoutes({
    json:(res,body,status=200)=>({status,body}),readJsonBody:async()=>({}),
    onboarding:{state:async()=>{throw new Error('broken');}},toolCheck:{},
  });
  const result=await handle({req:{method:'GET',headers:{}},res:{},pathname:'/api/onboarding',office:true});
  assert.equal(result.status,500);
});

test('보내기에 실패한 이유는 도착이 확인되기 전까지만 알려 준다',async context=>{
  const {onboarding,delivery}=await fixture(context);
  delivery.arrived=false;
  delivery.result={ok:false,error:'claude_unreachable',status:502};
  await onboarding.startTask('plan');
  assert.equal((await onboarding.state()).task.failure,'claude_unreachable');
  delivery.arrived=true;
  assert.equal((await onboarding.state()).task.failure,'');
});

test('이유를 아는 실패는 맥이 응답하지 않는 것으로 보이지 않게 409로 답한다',async()=>{
  const handle=createOnboardingRoutes({
    json:(res,body,status=200)=>({status,body}),readJsonBody:async()=>({body:{id:'plan'}}),
    onboarding:{startTask:async()=>({ok:false,error:'claude_not_installed',status:503})},toolCheck:{},
  });
  const result=await handle({
    req:{method:'POST',headers:{'x-sigren-action':'onboarding'}},res:{},pathname:'/api/onboarding/task',office:true,sameOriginWrite:()=>true,
  });
  assert.deepEqual(result,{status:409,body:{ok:false,error:'claude_not_installed'}});
});

test('서버는 화면이 요청을 끊기 5초 전까지는 답한다',()=>{
  const screen=readFileSync(new URL('../office/src/net.js',import.meta.url),'utf8');
  const screenLimit=Number(/TIMEOUT=(\d+)e3/.exec(screen)[1]);
  assert.ok(DEFAULT_CLI_TIMEOUT_SEC<=screenLimit-5);
});

test('Claude Code 준비 상태는 로그인 성공 여부만 보고 출력은 내보내지 않는다',async()=>{
  const stateOf=async({help='--restricted --permission-prompts --replay-user-messages --strict-mcp-config --setting-sources --session-id --append-system-prompt',code=0,found=true})=>{
    const run=async(command,args)=>{
      if(command!=='/fake/claude')return {stdout:''};
      if(args[0]==='--help')return {stdout:help};
      assert.deepEqual(args,['auth','status']);
      if(code)throw Object.assign(new Error('x'),{code});
      return {stdout:'{"email":"secret@example.com"}'};
    };
    const check=createToolCheck({
      run,
      resolveClaude:()=>({exists:found,path:'/fake/claude'}),
    });
    const result=await check.check();
    assert.doesNotMatch(JSON.stringify(result),/secret/);
    return result.state;
  };
  assert.equal(await stateOf({}),'ready');
  assert.equal(await stateOf({found:false}),'claude_not_installed');
  assert.equal(await stateOf({help:'--print'}),'claude_old');
  assert.equal(await stateOf({code:1}),'claude_not_logged_in');
  assert.equal(await stateOf({code:'ETIMEDOUT'}),'unknown');
});

test('전해졌지만 답하지 못하고 멈췄으면 까닭을 보여 주고 다시 맡길 수 있다',async context=>{
  const runtimeDir=await mkdtemp(join(tmpdir(),'sigren-onboarding-stop-'));
  context.after(()=>rm(runtimeDir,{recursive:true,force:true}));
  const ownerStore=createOwnerStore(runtimeDir);
  await ownerStore.save({name:'민지',configured:true,teamHeads:{staff:STAFF}});
  const sent=[];
  let stop={status:'failed',failure:'claude_limit'};
  const onboarding=await createOnboarding({
    runtimeDir,ownerStore,readReply:()=>null,readStop:()=>stop,
    personalConnect:{sendToSession:async order=>{sent.push(order);return {ok:true};}},
    sendChecks:()=>({latestSequence:()=>1,wasSaved:()=>true}),
    toolCheck:{suggestedName:async()=>''},
  });
  await onboarding.startTask('plan');
  const {task}=await onboarding.state();
  assert.deepEqual([task.stopped,task.failure],[true,'claude_limit']);
  await onboarding.startTask('plan');
  assert.equal(sent.length,2);
  stop={status:'running',failure:''};
  await onboarding.startTask('plan');
  assert.equal(sent.length,2);
});
