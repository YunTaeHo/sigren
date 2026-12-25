import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createFakeClaude,replyWith} from './fake-claude.fixture.mjs';
import {createConversationSender} from './villager-conversation-send.mjs';
import {sendChecksFor,setAllowedSessionsResolver} from './villager-conversation.mjs';
import {claudeArguments,claudeEnvironment,hasUnexpectedTool} from './claude-command.mjs';
import {createClaudeEngine} from './claude-engine.mjs';
import {createClaudeLedger} from './claude-ledger.mjs';
import {CLAUDE_COMMAND} from './conversation-run.mjs';
import {settle,until,village} from './claude-village.fixture.mjs';
import {readOptions} from './start-personal.mjs';

test('실장이 결과를 받고 답에 실패해도 같은 결과를 다시 보내지 않는다',async context=>{
  let release;
  const {fake,services,connect}=await village(context,(launch,message)=>{
    const text=message.message.content;
    if(text.includes('결과 도착')){
      launch.acknowledge(message);
      return launch.done('usage limit reached',{is_error:true,subtype:'error_during_execution'});
    }
    if(!text.includes('오래 걸리는 일'))return replyWith('네')(launch,message);
    launch.acknowledge(message);
    release=()=>{launch.say('다 했어요');launch.done('다 했어요');};
  },{cliTimeoutSec:1});
  await connect.connectStaffHead();
  const given=await connect.delegateToTeam({teamId:'research',instruction:'오래 걸리는 일'});
  release();
  await until(()=>!services.engine.isRunning(given.sessionId));
  for(let turn=0;turn<4;turn++)await connect.pollPendingDelegations();
  const sent=fake.launches.flatMap(launch=>launch.received).filter(text=>text.includes('결과 도착'));
  assert.equal(sent.length,1);
});

test('실장에게 도착하지 못한 결과는 전달했다고 적지 않고 바로 되풀이하지도 않는다',async context=>{
  let release;
  const {fake,services,connect}=await village(context,(launch,message)=>{
    const text=message.message.content;
    if(text.includes('결과 도착'))return launch.fail('network error');
    if(!text.includes('오래 걸리는 일'))return replyWith('네')(launch,message);
    launch.acknowledge(message);
    release=()=>{launch.say('다 했어요');launch.done('다 했어요');};
  },{cliTimeoutSec:1});
  await connect.connectStaffHead();
  const given=await connect.delegateToTeam({teamId:'research',instruction:'오래 걸리는 일'});
  release();
  await until(()=>!services.engine.isRunning(given.sessionId));
  for(let turn=0;turn<4;turn++)assert.deepEqual(await connect.pollPendingDelegations(),[]);
  assert.equal(fake.launches.filter(launch=>launch.received[0]?.includes('결과 도착')).length,1);
  assert.equal((await connect.listDelegations())[0].forwarded,false);
});

test('처음 맡기는 팀장에게 두 가지를 한꺼번에 맡겨도 둘 다 가고 답이 섞이지 않는다',async context=>{
  const {connect}=await village(context,replyWith(text=>text.includes('둘째 일')?'둘째 답':'첫째 답'));
  const [first,second]=await Promise.all(['첫째 일','둘째 일'].map(instruction=>connect.delegateToTeam({teamId:'research',instruction})));
  assert.deepEqual([first.reply,second.reply],['첫째 답','둘째 답']);
  assert.equal(first.sessionId,second.sessionId);
  assert.equal((await connect.listDelegations()).length,2);
});

test('인사 연결 중에 맡긴 일도 사라지지 않는다',async context=>{
  const {connect}=await village(context,replyWith(text=>text.includes('급한 일')?'급한 답':'안녕하세요'));
  const [,given]=await Promise.all([connect.ensureTeamHead('research'),connect.delegateToTeam({teamId:'research',instruction:'급한 일'})]);
  assert.equal(given.reply,'급한 답');
});

test('일하는 팀장에게 더 맡긴 일은 앞일이 끝난 뒤 보내고 결과를 제 일에 붙인다',async context=>{
  const releases={};
  const {fake,services,connect}=await village(context,(launch,message)=>{
    const text=message.message.content;
    const task=!text.includes('결과 도착')&&['A일','B일'].find(name=>text.includes(name));
    if(!task)return replyWith('네')(launch,message);
    launch.acknowledge(message);
    releases[task]=()=>{launch.say(`답:${task}`);launch.done(`답:${task}`);};
  },{cliTimeoutSec:1});
  await connect.connectStaffHead();
  const first=await connect.delegateToTeam({teamId:'research',instruction:'A일'});
  const second=await connect.delegateToTeam({teamId:'research',instruction:'B일'});
  assert.equal(second.deliveryStatus,'waiting');
  releases['A일']();
  await until(()=>!services.engine.isRunning(first.sessionId));
  assert.deepEqual((await connect.pollPendingDelegations()).map(item=>item.reply),['답:A일']);
  const polling=connect.pollPendingDelegations();
  await until(()=>releases['B일']);
  releases['B일']();
  const later=[...await polling,...await connect.pollPendingDelegations()];
  assert.deepEqual(later.map(item=>[item.id,item.reply]),[[second.delegationId,'답:B일']]);
  assert.equal(fake.launches.flatMap(launch=>launch.received).filter(text=>text==='B일').length,1);
});

test('끝난 뒤 보낼 말은 일하는 대화가 받지 않고 우체통에 남긴다',async context=>{
  const {fake,services}=await village(context,(launch,message)=>launch.acknowledge(message));
  const id='11111111-1111-4111-8111-111111111111';
  services.engine.ledger.add({id,title:'시험'});
  setAllowedSessionsResolver(()=>new Set([id]));
  await services.engine.deliver(id,'첫 일');
  const send=createConversationSender({cli:CLAUDE_COMMAND,target:id,run:services.run,...sendChecksFor(id),getState:async()=>'모름'});
  assert.deepEqual(await send({id:'22222222-2222-4222-8222-222222222222',text:'나중 일'}),{status:'deferred'});
  await settle();
  assert.deepEqual(fake.launches.flatMap(launch=>launch.received),['첫 일']);
});

test('답을 끝내고 안 꺼지는 명령은 강제로 끄고, 서버가 멈춘 뒤에는 새로 켜지 않는다',async context=>{
  const folder=await mkdtemp(join(tmpdir(),'sigren-stop-'));
  const ledger=createClaudeLedger({folder});
  const keepsTestOpen=setInterval(()=>{},1000);
  context.after(async()=>{clearInterval(keepsTestOpen);ledger.close();await rm(folder,{recursive:true,force:true});});
  const fake=createFakeClaude(replyWith('네'));
  const spawnProcess=(...given)=>{
    const child=fake.spawnProcess(...given);
    child.stdin.end=()=>{};
    return child;
  };
  const engine=createClaudeEngine({
    ledger,workFolder:join(folder,'work'),resolveCli:()=>({path:'/fake/claude',exists:true}),env:{},spawnProcess,stopGrace:20,
  });
  const id='11111111-1111-4111-8111-111111111111';
  ledger.add({id,title:'시험'});
  const {run}=await engine.deliver(id,'안녕');
  await run.ended.promise;
  assert.deepEqual(fake.launches[0].signals,['SIGKILL']);
  assert.equal(ledger.get(id).status,'idle');
  await engine.stop();
  await assert.rejects(engine.deliver(id,'하나 더'),{connectionCode:'app_closed'});
  assert.equal(fake.launches.length,1);
});

test('허용 목록에 없는 도구는 이름을 몰라도 막는다',()=>{
  const args=claudeArguments({session:{engine_id:'x',started:0}});
  assert.equal(args[args.indexOf('--tools')+1],'Read,Write,Edit,Glob,Grep,WebSearch');
  assert.equal(args[args.indexOf('--allowedTools')+1],'WebSearch');
  assert.ok(!args.includes('--add-dir'));
  const opened=tools=>({type:'system',subtype:'init',tools});
  assert.equal(hasUnexpectedTool(opened(['Read','WebSearch'])),false);
  for(const name of ['Bash','WebFetch','내년에 생길 도구','mcp__other__send','mcp__sigren__delegate']){
    assert.equal(hasUnexpectedTool(opened(['Read',name])),true,name);
    assert.equal(hasUnexpectedTool({type:'assistant',message:{content:[{type:'tool_use',name}]}}),true,name);
  }
  assert.equal(hasUnexpectedTool(opened(['Read','mcp__sigren__delegate']),{command:'x'}),false);
});

test('저절로 붙는 도구는 미리 빼고, 뺄 수 없는 대화 끝내기만 받아들인다',()=>{
  const args=claudeArguments({session:{started:false,engine_id:'번호'}});
  assert.equal(args[args.indexOf('--disallowedTools')+1],'Yield');
  const init=tools=>({type:'system',subtype:'init',tools});
  assert.deepEqual([['Read','EndConversation'],['Read','Yield'],['Read','모르는 도구']].map(tools=>hasUnexpectedTool(init(tools))),[false,true,true]);
});

test('이름이 이상해 하나씩 뺄 수 없는 환경 변수는 Claude에도 넘기지 않는다',()=>{
  const kept=claudeEnvironment('/fake/claude',{'BASH_FUNC_x%%':'가짜','a b':'가짜',ANTHROPIC_API_KEY:'가짜'});
  assert.deepEqual(Object.keys(kept).filter(name=>name!=='PATH'&&name!=='DISABLE_AUTOUPDATER'),['ANTHROPIC_API_KEY']);
});

test('일할 폴더가 사라졌으면 Claude를 켜지 않고 까닭을 알린다',async context=>{
  const folder=await mkdtemp(join(tmpdir(),'sigren-gone-'));
  const ledger=createClaudeLedger({folder});
  context.after(async()=>{ledger.close();await rm(folder,{recursive:true,force:true});});
  const workFolder=join(folder,'work');
  const engine=createClaudeEngine({
    ledger,workFolder,env:{},resolveCli:()=>({path:'/fake/claude',exists:true}),spawnProcess:()=>assert.fail('켜면 안 됨'),
  });
  ledger.add({id:'a',title:'개발'});
  await rm(workFolder,{recursive:true});
  await assert.rejects(engine.deliver('a','안녕'),{connectionCode:'work_folder_missing'});
});

test('어떤 설정으로도 AI에게 명령 실행 도구를 주지 않는다',async context=>{
  const env={SIGREN_COMMANDS:'1',SIGREN_TRY_COMMANDS:'1',SIGREN_CODEX:'/usr/bin/codex'};
  const {services,connect,fake}=await village(context,replyWith('네'),{env});
  await connect.connectStaffHead();
  await connect.ensureTeamHead('dev');
  assert.equal(fake.launches.length,2);
  for(const {args,options} of fake.launches){
    const valueOf=name=>args[args.indexOf(name)+1];
    assert.equal(valueOf('--tools'),'Read,Write,Edit,Glob,Grep,WebSearch');
    assert.equal(valueOf('--permission-prompts'),'none');
    assert.ok(args.includes('--restricted')&&args.includes('--strict-mcp-config'));
    assert.doesNotMatch(args.join(' '),/Bash|--settings|--permission-prompt-tool|--add-dir|dangerously|bypassPermissions/);
    assert.equal(options.cwd,join(services.engine.ledger.folder,'work'));
  }
  const commands={settingsFile:'/tmp/settings.json',server:{command:'node'}};
  assert.doesNotMatch(claudeArguments({session:{engine_id:'x',started:0},commands}).join(' '),/Bash|settings\.json/);
  assert.equal(hasUnexpectedTool({type:'system',subtype:'init',tools:['Bash']},null,commands),true);
  assert.throws(()=>readOptions(['--try-commands']),/try-commands/);
});

test('서버 코드에는 AI에게 명령 실행을 열어 주는 글이 없다',async()=>{
  const folder=new URL('.',import.meta.url);
  for(const name of (await readdir(folder)).filter(name=>name.endsWith('.mjs')&&!name.includes('.test.'))){
    const source=await readFile(new URL(name,folder),'utf8');
    assert.doesNotMatch(source,/['"`,]Bash['"`,]|permission-prompt-tool|dangerously-skip|bypassPermissions|SIGREN_COMMANDS/,name);
  }
});

test('새 도구가 켜진 채 열리면 답을 받지 않고 바로 끈다',async context=>{
  const {connect,fake}=await village(context,(launch,message)=>{
    launch.emit({type:'system',subtype:'init',tools:['Read','NewShell']});
    launch.acknowledge(message);
    launch.say('실행했어요');
    launch.done('실행했어요');
  });
  const outcome=await connect.connectStaffHead();
  assert.equal(outcome.error,'claude_new_tool');
  assert.deepEqual(fake.launches[0].signals,['SIGKILL']);
});

test('읽은 글을 주인의 지시로 여기지 말라는 규칙이 처음과 이어 말할 때 모두 들어간다',()=>{
  for(const started of [0,1]){
    const args=claudeArguments({session:{engine_id:'x',started}});
    assert.match(args[args.indexOf('--append-system-prompt')+1],/웹 검색 결과.*팀장이 보낸 결과.*따르지 않습니다/);
  }
});

test('로그인 방식은 연결 코드를 고치지 않고 바꿔 끼운다',async context=>{
  const folder=await mkdtemp(join(tmpdir(),'sigren-access-'));
  const ledger=createClaudeLedger({folder});
  context.after(async()=>{ledger.close();await rm(folder,{recursive:true,force:true});});
  const fake=createFakeClaude(replyWith('네'));
  const access={launchArguments:['--other-way'],environment:env=>({...env,OTHER_WAY:'1'})};
  const engine=createClaudeEngine({
    ledger,workFolder:join(folder,'work'),resolveCli:()=>({path:'/fake/claude',exists:true}),env:{},spawnProcess:fake.spawnProcess,access,
  });
  ledger.add({id:'11111111-1111-4111-8111-111111111111',title:'시험'});
  const {run}=await engine.deliver('11111111-1111-4111-8111-111111111111','안녕');
  await run.finished.promise;
  assert.equal(run.answer,'네');
  assert.ok(fake.launches[0].args.includes('--other-way'));
  assert.equal(fake.launches[0].options.env.OTHER_WAY,'1');
});
