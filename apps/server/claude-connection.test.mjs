import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {replyWith} from './fake-claude.fixture.mjs';
import {createConversationSender} from './villager-conversation-send.mjs';
import {readConversation,readLiveVillager,readSessionStatus,sendChecksFor,setAllowedSessionsResolver} from './villager-conversation.mjs';
import {createWorkReader,hasArrived,setOwnSessionsForWork} from './session-work.mjs';
import {readVillagerMonitor} from './monitor.mjs';
import {claudeArguments,claudeEnvironment,failureCode,missingOptions} from './claude-command.mjs';
import {CLAUDE_COMMAND} from './conversation-run.mjs';
import {deliveryWire} from './delivery-document.mjs';
import {settle,until,village} from './claude-village.fixture.mjs';

test('다른 앱 없이 실장을 연결하고 첫 답을 받고 이어 말한다',async context=>{
  const {fake,otherCalls,connect}=await village(context,replyWith(text=>`답: ${text.split('\n')[0]}`));
  const made=await connect.connectStaffHead();
  assert.equal(made.ok,true,made.error);
  assert.match(made.reply,/^답: \[시그렌 역할 설정\]/);
  const second=await connect.sendToSession({sessionId:made.sessionId,text:'내일 할 일 정리해 줘'});
  assert.equal(second.reply,'답: 내일 할 일 정리해 줘');
  assert.deepEqual(otherCalls,[]);
  assert.ok(fake.launches[0].args.includes('--session-id'));
  assert.ok(fake.launches[1].args.includes('--resume'));
  assert.deepEqual(readConversation(made.sessionId).messages.map(message=>message.role),['assistant','user','assistant']);
  assert.equal(readVillagerMonitor({all:true,ownIds:new Set([made.sessionId])}).listed.get(made.sessionId).status,'idle');
});

test('실장이 팀장에게 맡긴 일의 결과가 실장에게 돌아온다',async context=>{
  const {fake,connect}=await village(context,replyWith(text=>text.includes('사례 찾아 줘')?'사례 세 개':'알겠어요'));
  await connect.connectStaffHead();
  const given=await connect.delegateToTeam({teamId:'research',instruction:'사례 찾아 줘'});
  assert.equal(given.reply,'사례 세 개');
  const again=await connect.delegateToTeam({teamId:'research',instruction:'하나 더 사례 찾아 줘'});
  assert.equal(again.sessionId,given.sessionId);
  assert.ok(fake.launches[0].args.includes('--mcp-config'),'실장만 맡기기 도구를 받는다');
  assert.ok(!fake.launches[1].args.includes('--mcp-config'));
});

test('늦게 끝난 팀장 결과도 실장에게 한 번만 전한다',async context=>{
  let release;
  const {fake,services,connect}=await village(context,(launch,message)=>{
    const slow=message.message.content.includes('오래 걸리는 일')&&!message.message.content.includes('결과 도착');
    if(!slow)return replyWith('네')(launch,message);
    launch.acknowledge(message);
    release=()=>{launch.say('다 했어요');launch.done('다 했어요');};
  },{cliTimeoutSec:1});
  await connect.connectStaffHead();
  const given=await connect.delegateToTeam({teamId:'research',instruction:'오래 걸리는 일'});
  assert.equal(given.status,'pending');
  assert.deepEqual(await connect.pollPendingDelegations(),[]);
  release();
  await until(()=>!services.engine.isRunning(given.sessionId));
  assert.deepEqual((await connect.pollPendingDelegations()).map(item=>item.reply),['다 했어요']);
  assert.deepEqual(await connect.pollPendingDelegations(),[]);
  assert.match(fake.launches.at(-1).received[0],/팀장 결과 도착[\s\S]*다 했어요[\s\S]*report 도구/);
});

test('일하는 중에 보낸 말은 새로 켜지 않고 하던 일에 바로 들어가며 도착을 확인한다',async context=>{
  let first;
  const {fake,services}=await village(context,(launch,message)=>{
    launch.acknowledge(message);
    if(!first){first=launch;launch.use('t1','Read');return;}
    launch.say('바꿔서 했어요');
    launch.done('바꿔서 했어요');
  });
  services.engine.ledger.add({id:'11111111-1111-4111-8111-111111111111',title:'시험'});
  const id='11111111-1111-4111-8111-111111111111';
  setAllowedSessionsResolver(()=>new Set([id]));
  setOwnSessionsForWork(()=>new Set([id]));
  await services.engine.deliver(id,'첫 일');
  await until(()=>createWorkReader()('villager:'+id).running);
  const work=createWorkReader()('villager:'+id);
  assert.deepEqual(work.steps.map(step=>step.state),['running']);
  assert.ok(!JSON.stringify(work).includes('값'),'도구에 넘긴 내용은 남기지 않는다');
  const checks=sendChecksFor(id);
  const send=createConversationSender({cli:CLAUDE_COMMAND,target:id,run:services.run,...checks,getState:async()=>readSessionStatus(id)});
  assert.deepEqual(await send({id:'22222222-2222-4222-8222-222222222222',text:'방향을 바꿔 줘',now:true}),{status:'saved'});
  assert.equal(fake.launches.length,1);
  assert.deepEqual(first.received,['첫 일','방향을 바꿔 줘']);
  await until(()=>readSessionStatus(id)==='idle');
  assert.equal(createWorkReader()('villager:'+id).running,false);
});

test('우체통이 붙인 확인 명령 대신 본문을 넣고 기록에는 전달 번호를 남긴다',async context=>{
  const id='11111111-1111-4111-8111-111111111111';
  const direct={key:'villager:'+id,id:'33333333-3333-4333-8333-333333333333',documentKind:'direct',text:'할 일 알려 줘'};
  const notice={key:'villager:'+id,id:'44444444-4444-4444-8444-444444444444',documentKind:'notice',text:'회의가 끝났어요\n\n받았으면 먼저 표시를 남겨 주세요'};
  const box=[direct,notice];
  const {fake,services}=await village(context,replyWith('네'),{findDelivery:(key,number)=>box.find(item=>item.id===number)});
  services.engine.ledger.add({id,title:'시험'});
  await services.engine.deliver(id,deliveryWire(direct));
  await until(()=>!services.engine.isRunning(id));
  await services.engine.deliver(id,deliveryWire(notice));
  await until(()=>!services.engine.isRunning(id));
  assert.deepEqual(fake.launches.map(launch=>launch.received[0]),['할 일 알려 줘','[시그렌 알림] 회의가 끝났어요']);
  assert.equal(hasArrived(direct.key,direct.id,0),true);
  assert.equal(hasArrived(notice.key,notice.id,0),true);
  assert.equal(hasArrived(direct.key,'55555555-5555-4555-8555-555555555555',0),false);
});

test('로그인이 안 됐으면 대화를 만들지 않고 까닭을 알려 준다',async context=>{
  const {connect,services,ownerStore}=await village(context,(launch,message)=>{
    launch.acknowledge(message);
    launch.emit({type:'assistant',message:{model:'<synthetic>',content:[{type:'text',text:'Not logged in · Please run /login'}]}});
    launch.done('Not logged in · Please run /login',{is_error:true});
  });
  const outcome=await connect.connectStaffHead();
  assert.equal(outcome.error,'claude_not_logged_in');
  assert.deepEqual(services.engine.ledger.list(),[]);
  assert.deepEqual((await ownerStore.load()).teamHeads,{});
});

test('Claude Code가 없으면 켜 보지 않고 없다고 답한다',async context=>{
  const {connect,fake}=await village(context,replyWith('네'),{claude:false});
  assert.equal((await connect.connectStaffHead()).error,'claude_not_installed');
  assert.equal(fake.launches.length,0);
});

test('한도에 걸리면 답으로 치지 않고 대화창에 까닭을 남긴다',async context=>{
  let limited=false;
  const {connect,services}=await village(context,(launch,message)=>{
    if(!limited)return replyWith('안녕하세요')(launch,message);
    launch.acknowledge(message);
    launch.done("You've hit your limit",{is_error:true});
  });
  const {sessionId}=await connect.connectStaffHead();
  limited=true;
  assert.equal((await connect.sendToSession({sessionId,text:'하나 더'})).error,'claude_limit');
  assert.deepEqual(services.readStop(sessionId),{status:'failed',failure:'claude_limit'});
  assert.equal(readConversation(sessionId).messages.at(-1).role,'user');
  assert.match(readLiveVillager(sessionId).at(-1).text,/사용 한도에 닿았어요/);
});

test('Claude Code 쪽 기록이 지워졌으면 시그렌 장부로 이어 간다',async context=>{
  const {connect,fake}=await village(context,(launch,message,count)=>{
    if(count===2)return launch.fail('No conversation found with session ID: x\n');
    replyWith(count===1?'제 이름은 단비예요':'단비예요')(launch,message);
  });
  const {sessionId}=await connect.connectStaffHead();
  const next=await connect.sendToSession({sessionId,text:'이름이 뭐였죠?'});
  assert.equal(next.reply,'단비예요');
  const [handed]=fake.launches[2].received;
  assert.match(handed,/제 이름은 단비예요/);
  assert.match(handed,/이름이 뭐였죠\?$/);
  assert.equal(readConversation(sessionId).messages.filter(message=>message.text==='이름이 뭐였죠?').length,1);
});

test('앱이 꺼지면 하던 일을 중단됨으로 적고 다시 켜면 이어 말할 수 있다',async context=>{
  let hold=false;
  const {connect,services,open}=await village(context,(launch,message)=>{
    if(!hold)return replyWith('네')(launch,message);
    launch.acknowledge(message);
  });
  const {sessionId}=await connect.connectStaffHead();
  hold=true;
  await services.engine.deliver(sessionId,'긴 일');
  await settle();
  await services.close();
  const reopened=await open();
  assert.deepEqual(reopened.readStop(sessionId),{status:'interrupted',failure:'app_closed'});
  hold=false;
  await reopened.engine.deliver(sessionId,'이어서 해 줘');
  await until(()=>reopened.readStop(sessionId).status==='idle');
  await reopened.close();
});

test('갑자기 꺼져 일하는 중으로 남은 대화도 다시 켤 때 중단됨으로 바꾼다',async context=>{
  const {services,open}=await village(context,replyWith('네'));
  const id='11111111-1111-4111-8111-111111111111';
  services.engine.ledger.add({id,title:'시험'});
  services.engine.ledger.setStatus(id,'running');
  const reopened=await open();
  assert.equal(reopened.readStop(id).status,'interrupted');
  await reopened.close();
});

test('없어진 연결을 쓰던 사람은 옛 담당자를 따로 두고 실장 연결부터 다시 시작한다',async context=>{
  const {ownerStore,runtimeDir,open}=await village(context,replyWith('네'));
  await writeFile(join(runtimeDir,'connection.json'),JSON.stringify({engine:'gone',heads:{}}));
  await ownerStore.save({teamHeads:{staff:'old_session_1'}});
  const reopened=await open();
  assert.equal(reopened.connection.selected(),'claude');
  assert.equal(reopened.connection.resolve().path,CLAUDE_COMMAND);
  assert.deepEqual((await ownerStore.load()).teamHeads,{});
  assert.deepEqual(JSON.parse(await readFile(join(runtimeDir,'connection.json'),'utf8')).heads.gone,{staff:'old_session_1'});
  assert.equal((await reopened.connection.choose('gone')).error,'invalid');
  await reopened.close();
});

test('명령에는 프로그램 실행과 개인 설정을 끄는 조건이 늘 들어간다',()=>{
  const args=claudeArguments({session:{engine_id:'x',started:0}});
  assert.ok(args.includes('--restricted')&&args.includes('--strict-mcp-config'));
  assert.equal(args[args.indexOf('--setting-sources')+1],'');
  assert.equal(args[args.indexOf('--permission-prompts')+1],'none');
  assert.doesNotMatch(args[args.indexOf('--tools')+1],/Bash|WebFetch/);
  assert.ok(!args.some(arg=>/bypass|dangerously/i.test(arg)));
  const env=claudeEnvironment('/opt/tools/claude',{PATH:'/usr/bin',CLAUDECODE:'1',CLAUDE_CODE_ENTRYPOINT:'cli',HOME:'/h'});
  assert.equal(env.CLAUDECODE,undefined);
  assert.equal(env.CLAUDE_CODE_ENTRYPOINT,undefined);
  assert.match(env.PATH,/^\/opt\/tools:/);
});

test('오래된 판과 실패 까닭을 가려낸다',()=>{
  assert.deepEqual(missingOptions(claudeArguments({session:{}}).join(' ')+' --session-id'),[]);
  assert.ok(missingOptions('--print').includes('--restricted'));
  assert.equal(failureCode("error: unknown option '--restricted'"),'claude_old');
  assert.equal(failureCode('spawn claude ENOENT'),'claude_not_installed');
  assert.equal(failureCode('무슨 일인지 모름'),'claude_failed');
});

test('연결 코드는 로그인 정보가 있는 곳을 열지 않는다',async()=>{
  const folder=new URL('.',import.meta.url);
  const names=(await readdir(folder)).filter(name=>/^(claude-|conversation-|connection-|services-conversation|staff-tools|tool-check)/.test(name)&&!name.includes('.test.'));
  assert.ok(names.length>=8);
  for(const name of names){
    assert.doesNotMatch(await readFile(new URL(name,folder),'utf8'),/\.credentials|find-generic-password|\.claude\.json|ANTHROPIC_API_KEY|OAUTH_TOKEN/,name);
  }
});
