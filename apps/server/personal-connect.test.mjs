import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile,chmod} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createOwnerStore} from './owner-profile.mjs';
import {createPersonalConnect} from './personal-connect.mjs';
import {isSetupPromptText,SETUP_PROMPT_MARKER} from './resident-prompt.mjs';
import {resolveClaudeCli} from './claude-cli-path.mjs';
import {STAFF_TOOL_LIST} from './staff-tools.mjs';
import {DEFAULT_ROSTER,UNCONNECTED_LABEL} from '../../shared/game-rules/default-roster.js';
import {createSigrenApp} from './sigren.mjs';

function createFakeVillager(){
  const calls=[];
  let sequence=0;
  const run=async(cli,args)=>{
    calls.push({cli,args});
    assert.ok(!args.includes('list'),'앱은 다른 대화 목록(session list)을 읽지 않는다');
    assert.ok(!args.includes('full-access'),'권한은 항상 guard만 사용한다');
    if(args[0]==='session'&&args[1]==='resume'){
      const dash=args.indexOf('--');
      return {stdout:JSON.stringify({session:{id:args[dash+1]},status:'saved'})};
    }
    assert.ok(args.includes('--permission')&&args[args.indexOf('--permission')+1]==='guard');
    sequence+=1;
    return {stdout:JSON.stringify({session:{id:`fake_session_${sequence}`}})};
  };
  return {calls,run};
}

test('실장과 개발자용 네 명만 연결 전 문구와 함께 보이고, 나머지 자리는 지우지 않는다',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'sigren-personal-roster-'));
  try{
    const ownerStore=createOwnerStore(dir);
    const fake=createFakeVillager();
    const connect=createPersonalConnect({ownerStore,run:fake.run,cli:'fake-villager'});
    const members=await connect.roster();
    assert.deepEqual(members.map(item=>item.seatId),['staff-head','research-head','dev-head','qa-head','review-head']);
    assert.equal(DEFAULT_ROSTER.length,14);
    const staffHead=members.find(item=>item.label==='실장');
    assert.equal(staffHead.team,'staff');
    assert.equal(staffHead.head,true);
    assert.ok(members.every(item=>item.connected===false&&item.statusLabel===UNCONNECTED_LABEL));
    assert.equal(fake.calls.length,0);
    await ownerStore.save({teamHeads:{plan:'plan-session-1'}});
    assert.ok((await connect.roster()).some(item=>item.seatId==='plan-head'&&item.connected),'전에 연결한 사람은 계속 보인다');
    const [{inputSchema}]=STAFF_TOOL_LIST;
    assert.deepEqual(inputSchema.properties.teamId.enum,['research','dev','qa','review']);
  }finally{
    await rm(dir,{recursive:true,force:true});
  }
});

test('실장 연결은 guard 모드로 실장 대화 하나만 만들고 중복 생성하지 않는다',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'sigren-personal-head-'));
  try{
    const ownerStore=createOwnerStore(dir);
    await ownerStore.save({name:'민지',call:'민지님',configured:true});
    const fake=createFakeVillager();
    const connect=createPersonalConnect({ownerStore,run:fake.run,cli:'fake-villager'});
    const [first,second]=await Promise.all([connect.connectStaffHead(),connect.connectStaffHead()]);
    assert.equal(first.ok,true);
    assert.equal(second.ok,true);
    assert.equal(first.sessionId,second.sessionId);
    assert.equal(fake.calls.length,1);
    const args=fake.calls[0].args;
    assert.equal(args[args.indexOf('--title')+1],'[Staff][실장] 실장');
    const prompt=args[args.length-1];
    assert.ok(prompt.startsWith(SETUP_PROMPT_MARKER));
    assert.equal(isSetupPromptText(prompt),true);
    assert.equal(isSetupPromptText('안녕하세요, 무엇을 도와드릴까요?'),false);
    assert.match(prompt,/민지님/);
    assert.match(prompt,/보내기.*삭제.*결제.*공개/);
    const third=await connect.connectStaffHead();
    assert.equal(third.created,false);
    assert.equal(third.sessionId,first.sessionId);
    assert.equal(fake.calls.length,1);
    const saved=await ownerStore.load();
    assert.equal(saved.teamHeads.staff,first.sessionId);
    assert.deepEqual(Object.keys(saved.teamHeads),['staff']);
  }finally{
    await rm(dir,{recursive:true,force:true});
  }
});

test('팀장은 처음 맡길 때 생성되고 두 번째 맡긴 일도 기존 대화로 전송된다',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'sigren-personal-lazy-'));
  try{
    const ownerStore=createOwnerStore(dir);
    await ownerStore.save({name:'지훈',call:'지훈님',configured:true});
    const fake=createFakeVillager();
    const connect=createPersonalConnect({ownerStore,run:fake.run,cli:'fake-villager',readReplyAfter:(id,after)=>({seq:after+1,text:'끝',stopReason:'stop'})});
    await connect.connectStaffHead();
    const first=await connect.delegateToTeam({teamId:'research',instruction:'시장 사례 3개 정리해 줘'});
    assert.equal(first.ok,true);
    assert.equal(first.created,true);
    assert.equal(fake.calls.length,2);
    assert.equal(fake.calls[1].args[fake.calls[1].args.indexOf('--title')+1],'[리서치][팀장] 리서치 팀장');
    const second=await connect.delegateToTeam({teamId:'research',instruction:'하나 더 비교해 줘'});
    assert.equal(second.ok,true);
    assert.equal(second.created,false);
    assert.equal(second.sent,true);
    assert.equal(second.deliveryStatus,'saved');
    assert.equal(second.sessionId,first.sessionId);
    assert.equal(fake.calls.length,3);
    assert.equal(fake.calls[2].args[0],'session');
    assert.equal(fake.calls[2].args[1],'resume');
    assert.equal(fake.calls[2].args.at(-2),first.sessionId);
    assert.equal(fake.calls[2].args.at(-1),'하나 더 비교해 줘');
    const ownIds=await connect.readOwnSessionIds();
    assert.equal(ownIds.size,2);
    assert.ok(ownIds.has(first.sessionId));
  }finally{
    await rm(dir,{recursive:true,force:true});
  }
});

test('Claude Code 실행 파일 탐색은 공식 위치(~/.local/bin/claude)를 먼저 찾고, 정해 준 자리에 없으면 없음으로 보고한다',async()=>{
  const fakeHome=await mkdtemp(join(tmpdir(),'sigren-villager-home-'));
  try{
    const binDir=join(fakeHome,'.local/bin');
    await (await import('node:fs/promises')).mkdir(binDir,{recursive:true});
    const binPath=join(binDir,'claude');
    await writeFile(binPath,'#!/bin/sh\necho ok\n','utf8');
    await chmod(binPath,0o755);
    assert.equal(resolveClaudeCli({explicit:join(fakeHome,'none'),env:{PATH:''},home:fakeHome}).exists,false);
    const found=resolveClaudeCli({env:{PATH:''},home:fakeHome});
    assert.equal(found.exists,true);
    assert.equal(found.path,binPath);
    assert.equal(found.source,'official-local-bin');
  }finally{
    await rm(fakeHome,{recursive:true,force:true});
  }
});

test('서버는 다른 대화 접근·Orca 접근을 막고, 실장 전용 열쇠와 포트 대체를 지원한다',async()=>{
  const runtimeDir=await mkdtemp(join(tmpdir(),'sigren-personal-rt-'));
  const fake=createFakeVillager();
  const app=await createSigrenApp({
    port:0,
    runtimeDir,
    autoStartTimers:false,
    probeToolsInHealth:false,
    villagerCli:'/bin/sh',
    run:fake.run,
    env:{...process.env,SIGREN_NOTIFY:'0'},
  });
  const bound=await app.listen();
  const base=`http://127.0.0.1:${bound.port}`;
  let secondApp=null;
  try{
    assert.deepEqual(Object.keys(bound),['port'],'보조 포트를 열지 않는다');
    secondApp=await createSigrenApp({
      port:bound.port,
      runtimeDir:await mkdtemp(join(tmpdir(),'sigren-personal-rt2-')),
      autoStartTimers:false,
      probeToolsInHealth:false,
      villagerCli:'/bin/sh',
      run:fake.run,
    });
    const secondBound=await secondApp.listen();
    assert.notEqual(secondBound.port,bound.port,'기본 포트가 차 있으면 다른 포트로 켠다');

    const foreignConv=await fetch(`${base}/api/villager-conversation?session=secret_diary_01`,{
      headers:{'x-sigren-read':'villager-conversation','sec-fetch-site':'same-origin'},
    });
    assert.equal(foreignConv.status,403);
    const foreignRecent=await fetch(`${base}/api/session/recent?key=villager:secret_diary_01`,{
      headers:{'x-sigren-read':'session-recent','sec-fetch-site':'same-origin'},
    });
    assert.equal(foreignRecent.status,403);
    const foreignOrca=await fetch(`${base}/api/session/recent?key=orca:any_orca_01`,{
      headers:{'x-sigren-read':'session-recent','sec-fetch-site':'same-origin'},
    });
    assert.equal(foreignOrca.status,403);
    const foreignOrder=await fetch(`${base}/api/session/order`,{
      method:'POST',
      headers:{
        'content-type':'application/json',
        origin:base,
        'sec-fetch-site':'same-origin',
        'x-sigren-action':'session-order',
      },
      body:JSON.stringify({provider:'villager',id:'secret_diary_01',text:'훔쳐보기'}),
    });
    assert.equal(foreignOrder.status,403);

    const savedOwner=await fetch(`${base}/api/owner`,{
      method:'POST',
      headers:{
        'content-type':'application/json',
        origin:base,
        'sec-fetch-site':'same-origin',
        'x-sigren-action':'owner',
      },
      body:JSON.stringify({name:'서연',call:'서연님',configured:true}),
    }).then(response=>response.json());
    assert.equal(savedOwner.ok,true);
    const connected=await fetch(`${base}/api/personal/connect-head`,{
      method:'POST',
      headers:{
        'content-type':'application/json',
        origin:base,
        'sec-fetch-site':'same-origin',
        'x-sigren-action':'personal',
      },
      body:'{}',
    }).then(response=>response.json());
    assert.equal(connected.ok,true);

    const staffToken=(await (await import('node:fs/promises')).readFile(join(runtimeDir,'staff-token'),'utf8')).trim();
    const delegated=await fetch(`${base}/api/personal/delegate`,{
      method:'POST',
      headers:{'content-type':'application/json','x-sigren-staff-token':staffToken},
      body:JSON.stringify({teamId:'research',instruction:'요약 부탁'}),
    }).then(response=>response.json());
    assert.equal(delegated.ok,true);
    assert.equal(delegated.created,true);
    const delegatedSecond=await fetch(`${base}/api/personal/delegate`,{
      method:'POST',
      headers:{'content-type':'application/json','x-sigren-staff-token':staffToken},
      body:JSON.stringify({teamId:'research',instruction:'추가 정리 부탁'}),
    }).then(response=>response.json());
    assert.equal(delegatedSecond.ok,true);
    assert.equal(delegatedSecond.created,false);
    assert.equal(delegatedSecond.deliveryStatus,'waiting','앞일이 끝나기 전에는 기다린다');
    const staffDeniedOwner=await fetch(`${base}/api/owner`,{
      method:'POST',
      headers:{'content-type':'application/json','x-sigren-staff-token':staffToken},
      body:JSON.stringify({name:'해커'}),
    });
    assert.equal(staffDeniedOwner.status,403);
    const reportOut=await fetch(`${base}/api/personal/report`,{
      method:'POST',
      headers:{'content-type':'application/json','x-sigren-staff-token':staffToken},
      body:JSON.stringify({result:'리서치 2건 취합 완료',why:'팀장 두 차례 응답 확인'}),
    }).then(response=>response.json());
    assert.equal(reportOut.ok,true);
  }finally{
    if(secondApp)await secondApp.close();
    await app.close();
    await rm(runtimeDir,{recursive:true,force:true});
  }
});

test('느린 팀장(시간 초과)도 대화 번호를 저장하고, 늦게 도착한 결과를 실장에게 한 번만 자동 전달한다(재시작 후 유지)',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'sigren-personal-slow-'));
  try{
    const ownerStore=createOwnerStore(dir);
    await ownerStore.save({name:'민지',call:'민지님',configured:true});
    const events=new Map();
    const sentToStaff=[];
    let createCalls=0;
    const run=async(cli,args)=>{
      if(args[0]==='session'&&args[1]==='list'){
        return {stdout:JSON.stringify({sessions:[{id:'slow_dev_001',title:'[개발][팀장] 개발 팀장',createdAt:new Date().toISOString()}]})};
      }
      if(args[0]==='session'&&args[1]==='resume'){
        const dash=args.indexOf('--');
        const targetId=args[dash+1];
        const text=args[dash+2];
        sentToStaff.push({targetId,text});
        return {stdout:JSON.stringify({session:{id:targetId},status:'saved'})};
      }
      createCalls+=1;
      const title=args[args.indexOf('--title')+1];
      assert.ok(args.includes('--timeout'),'대화 생성 시 짧은 --timeout을 전달해야 한다');
      if(title.includes('실장')){
        events.set('staff_001',[{seq:2,text:'안녕하세요, 실장입니다.'}]);
        return {stdout:JSON.stringify({session:{id:'staff_001'}})};
      }
      const timeoutError=new Error('timeout');
      timeoutError.killed=true;
      timeoutError.code='ETIMEDOUT';
      timeoutError.stdout='';
      throw timeoutError;
    };
    const readReplyAfter=(sessionId,afterSeq=0)=>{
      const list=(events.get(sessionId)||[]).filter(item=>item.seq>afterSeq);
      return list.at(-1)||null;
    };

    const connect1=createPersonalConnect({ownerStore,run,cli:'fake-villager',cliTimeoutSec:1,readReplyAfter});
    const head=await connect1.connectStaffHead();
    assert.equal(head.sessionId,'staff_001');

    const slow=await connect1.delegateToTeam({teamId:'dev',instruction:'긴 작업 실행해 줘'});
    assert.equal(slow.ok,true);
    assert.equal(slow.sessionId,'slow_dev_001');
    assert.equal(slow.status,'pending');
    assert.equal((await ownerStore.load()).teamHeads.dev,'slow_dev_001');
    assert.equal(createCalls,2);

    const beforeDone=await connect1.pollPendingDelegations();
    assert.equal(beforeDone.length,0);

    const connectAfterRestart=createPersonalConnect({ownerStore,run,cli:'fake-villager',cliTimeoutSec:1,readReplyAfter});
    events.set('slow_dev_001',[{seq:3,text:'50초 만에 개발 작업 완료!'}]);
    const forwarded=await connectAfterRestart.pollPendingDelegations();
    assert.equal(forwarded.length,1);
    assert.equal(sentToStaff.length,1);
    assert.equal(sentToStaff[0].targetId,'staff_001');
    assert.match(sentToStaff[0].text,/개발 팀장/);
    assert.match(sentToStaff[0].text,/50초 만에 개발 작업 완료!/);

    const forwardedAgain=await connectAfterRestart.pollPendingDelegations();
    assert.equal(forwardedAgain.length,0);
    assert.equal(sentToStaff.length,1,'같은 결과를 두 번 전달하지 않는다');
  }finally{
    await rm(dir,{recursive:true,force:true});
  }
});

test('App.jsx는 shutdownApp보다 먼저 closeSettings를 정의해 빈 화면을 막는다',async()=>{
  const {readFile}=await import('node:fs/promises');
  const source=await readFile(new URL('../office/src/App.jsx',import.meta.url),'utf8');
  const closeSettingsPos=source.indexOf('const closeSettings=useCallback');
  const shutdownPos=source.indexOf('const shutdownApp=useCallback');
  assert.ok(closeSettingsPos>0&&shutdownPos>0);
  assert.ok(closeSettingsPos<shutdownPos,'closeSettings must be declared before shutdownApp');
});

test('중간 말(toolUse)은 결과로 처리하지 않고, 실장 대기·재시작·연달아 맡기기·질문/실패 중단까지 한 번씩만 전한다',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'sigren-personal-tooluse-'));
  try{
    const ownerStore=createOwnerStore(dir);
    await ownerStore.save({name:'지민',call:'지민님',configured:true});
    const events=new Map();
    const statuses=new Map([['staff_1','idle']]);
    const sentToStaff=[];
    let seqCounter=0;
    const pushEvent=(sessionId,role,text,stopReason='stop')=>{
      seqCounter+=1;
      const list=events.get(sessionId)||[];
      list.push({seq:seqCounter,role,text,stopReason});
      events.set(sessionId,list);
      return seqCounter;
    };
    const readLastSeq=sessionId=>(events.get(sessionId)||[]).at(-1)?.seq||0;
    const readSessionStatus=sessionId=>statuses.get(sessionId)||'';
    const readReplyAfter=(sessionId,afterSeq=0,{finalOnly=true}={})=>{
      const list=(events.get(sessionId)||[]).filter(item=>{
        if(item.seq<=afterSeq||item.role!=='assistant')return false;
        if(finalOnly)return item.stopReason==='stop'||item.stopReason==='length';
        return true;
      });
      const last=list.at(-1);
      return last?{seq:last.seq,text:last.text,stopReason:last.stopReason,sessionStatus:readSessionStatus(sessionId)}:null;
    };
    const run=async(cli,args)=>{
      if(args[0]==='session'&&args[1]==='resume'){
        const dash=args.indexOf('--');
        const targetId=args[dash+1];
        const text=args[dash+2];
        if(targetId==='staff_1')sentToStaff.push(text);
        return {stdout:JSON.stringify({session:{id:targetId},status:'saved'})};
      }
      const title=args[args.indexOf('--title')+1];
      if(title.includes('실장')){
        pushEvent('staff_1','assistant','안녕하세요. 실장입니다.','stop');
        return {stdout:JSON.stringify({session:{id:'staff_1'}})};
      }
      if(title.includes('리서치')){
        statuses.set('research_1','running');
        pushEvent('research_1','assistant','중간 말: 자료를 찾아보겠습니다.','toolUse');
        return {stdout:JSON.stringify({session:{id:'research_1'},status:'running'})};
      }
      statuses.set('cs_head_1','awaiting_approval');
      pushEvent('cs_head_1','assistant','고객께 어떤 문구로 보낼까요?','toolUse');
      return {stdout:JSON.stringify({session:{id:'cs_head_1'},status:'awaiting_approval'})};
    };

    const connect1=createPersonalConnect({ownerStore,run,cli:'fake-villager',cliTimeoutSec:1,readReplyAfter,readSessionStatus,readLastSeq});
    await connect1.connectStaffHead();

    const first=await connect1.delegateToTeam({teamId:'research',instruction:'1차 조사'});
    assert.equal(first.status,'pending');
    assert.equal(first.reply,'');
    assert.equal((await connect1.pollPendingDelegations()).length,0,'toolUse 중간 말은 전달하지 않는다');

    const connectRestarted=createPersonalConnect({ownerStore,run,cli:'fake-villager',cliTimeoutSec:1,readReplyAfter,readSessionStatus,readLastSeq});
    pushEvent('research_1','assistant','최종 결과: 사과 배 귤','stop');
    statuses.set('research_1','idle');

    statuses.set('staff_1','running');
    assert.equal((await connectRestarted.pollPendingDelegations()).length,0,'실장이 바쁘면 버리지 않고 대기한다');
    statuses.set('staff_1','idle');

    const forwarded1=await connectRestarted.pollPendingDelegations();
    assert.equal(forwarded1.length,1);
    assert.match(sentToStaff[0],/최종 결과: 사과 배 귤/);
    assert.equal((await connectRestarted.pollPendingDelegations()).length,0,'같은 결과 재전달 금지');

    const second=await connectRestarted.delegateToTeam({teamId:'research',instruction:'2차 조사'});
    statuses.set('research_1','running');
    assert.equal(second.status,'pending');
    assert.equal((await connectRestarted.pollPendingDelegations()).length,0,'이전 1차 답을 2차 결과로 쓰지 않는다');
    pushEvent('research_1','assistant','2차 중간 말','toolUse');
    assert.equal((await connectRestarted.pollPendingDelegations()).length,0);
    pushEvent('research_1','assistant','2차 최종 결과: 포도','stop');
    statuses.set('research_1','idle');
    const forwarded2=await connectRestarted.pollPendingDelegations();
    assert.equal(forwarded2.length,1);
    assert.match(sentToStaff[1],/2차 최종 결과: 포도/);

    const csTask=await connectRestarted.delegateToTeam({teamId:'cs',instruction:'문의 초안 확인'});
    assert.equal(csTask.status,'pending');
    const stoppedNotice=await connectRestarted.pollPendingDelegations();
    assert.equal(stoppedNotice.length,1);
    assert.equal(stoppedNotice[0].status,'waiting_human');
    assert.match(sentToStaff[2],/팀장 확인 필요 · 문의 팀장/);
    assert.match(sentToStaff[2],/질문 또는 승인 대기 중/);
    assert.equal((await connectRestarted.pollPendingDelegations()).length,0);
  }finally{
    await rm(dir,{recursive:true,force:true});
  }
});

async function interruptedConnect(context,listed,failure='socket hang up'){
  const dir=await mkdtemp(join(tmpdir(),'sigren-personal-retry-'));
  context.after(()=>rm(dir,{recursive:true,force:true}));
  const ownerStore=createOwnerStore(dir);
  await ownerStore.save({name:'민지',configured:true});
  const counts={created:0};
  const run=async(cli,args)=>{
    if(args.includes('list'))return listed(counts);
    counts.created+=1;
    throw Object.assign(new Error(failure),{stdout:''});
  };
  const open=()=>createPersonalConnect({ownerStore,run,cli:'fake-villager'});
  return {counts,open};
}

test('연결이 끊겨 결과를 몰라도 다시 누르면 이미 생긴 실장을 찾아 쓰고 새로 만들지 않는다',async context=>{
  let visible=false;
  const {counts,open}=await interruptedConnect(context,()=>({
    stdout:JSON.stringify(visible?[{id:'made_before_1',title:'[Staff][실장] 실장',createdAt:new Date().toISOString()}]:[]),
  }));
  assert.ok((await open().connectStaffHead()).error);
  visible=true;
  const second=await open().connectStaffHead();
  assert.equal(second.sessionId,'made_before_1');
  assert.equal(counts.created,1);
});

test('이미 생겼는지 확인할 수 없으면 실장을 또 만들지 않고 멈춘다',async context=>{
  const {counts,open}=await interruptedConnect(context,()=>{throw new Error('list failed');});
  await open().connectStaffHead();
  assert.equal((await open().connectStaffHead()).error,'connect_unconfirmed');
  assert.equal(counts.created,1);
});

test('로그인 오류로 끝났어도 목록을 못 읽었으면 실장이 생겼을 수 있다고 본다',async context=>{
  const {counts,open}=await interruptedConnect(context,()=>{throw new Error('list failed');},'auth failed');
  await open().connectStaffHead();
  assert.equal((await open().connectStaffHead()).error,'connect_unconfirmed');
  assert.equal(counts.created,1);
});
