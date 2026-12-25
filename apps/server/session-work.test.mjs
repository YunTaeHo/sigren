import test from 'node:test';import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtemp,readFile,writeFile} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {villagerWork,orcaWork,createWorkReader,holdReady,orderMode,toolLabel} from './session-work.mjs';
import {createOutbox} from './outbox.mjs';
import {deliveryDocument} from './delivery-document.mjs';
import {createConversationSender} from './villager-conversation-send.mjs';

function villagerDb(events){
  const db=new DatabaseSync(':memory:');db.exec('CREATE TABLE talk_events(session,seq,at,kind,body)');
  events.forEach(([kind,body],i)=>db.prepare('INSERT INTO talk_events VALUES(?,?,?,?,?)').run('abcdef',i+1,1000*(i+1),kind,JSON.stringify(body)));
  return db;
}
const call=(id,name,args)=>['message',{message:{role:'assistant',content:[{type:'thinking',thinking:'속생각'},{type:'toolCall',id,name,arguments:args}]}}];
const done=(id,isError=false)=>['message',{message:{role:'toolResult',toolCallId:id,isError,content:[{type:'text',text:'결과 원문'}]}}];

test('마을 대화: 단계 이름·상태만, 할 일은 합쳐서',()=>{
  const db=villagerDb([['turnStart',{turnId:'t0'}],call('z','bash',{title:'지난 일'}),['turnEnd',{turnId:'t0'}],['turnStart',{turnId:'t1'}],
    call('p','write_todos',{merge:false,todos:[{id:'1',content:'첫째',status:'in_progress'},{id:'2',content:'둘째',status:'pending'}]}),done('p'),
    call('a','bash',{title:'코드 읽기',command:'cat 비공개경로'}),done('a'),
    call('q','write_todos',{todos:[{id:'1',content:'첫째',status:'completed'}]}),
    call('b','repl',{code:'x'})]);
  const w=createWorkReader({read:(k,old)=>villagerWork(db,'abcdef',old)})('villager:abcdef');
  assert.equal(w.turnId,'t1');
  assert.deepEqual(w.steps.map(s=>[s.title,s.state]),[['코드 읽기','done'],['브라우저 다루기','running']]);
  assert.deepEqual(w.plan.map(s=>s.state),['done','pending']);
  assert.doesNotMatch(JSON.stringify(w),/비공개경로|속생각|결과 원문|지난 일/);
  assert.equal(villagerWork(villagerDb([['turnStart',{turnId:'t'}],['turnEnd',{turnId:'t'}]]),'abcdef').turn,null);
});

test('오르카: 진행 중인 차례의 공개 도구만',()=>{
  const db=new DatabaseSync(':memory:');
  db.exec('CREATE TABLE journal_items(session_id,epoch,item_id,sequence,sequence_index,kind,hidden,root,payload_json,turn_marker)');
  const add=(seq,kind,body,hidden=0,root=1)=>db.prepare('INSERT INTO journal_items VALUES(?,?,?,?,0,?,?,?,?,?)').run('abcdef','e','i'+seq,seq,kind,hidden,root,JSON.stringify({body,observedAt:seq*1000}),kind==='turn'?1:0);
  add(1,'tool-call',{name:'shell',state:'completed',input:{command:'예전'}});
  add(2,'turn',{state:'running',startedAt:2000});
  add(3,'tool-call',{name:'shell',state:'completed',durationMs:50,input:{command:'node --test 비공개'}});
  add(4,'tool-call',{name:'shell',state:'running',input:{command:'rg 비공개'}},1);
  add(5,'tool-call',{name:'shell',state:'running',input:{command:'rg 비공개'}},0,0);
  add(6,'tool-call',{name:'edit_file',state:'running',input:{path:'비공개'}});
  let state;const reader=createWorkReader({read:(k,old,only)=>state=orcaWork(db,'abcdef',old,only),now:(t=>()=>t+=1000)(0)});
  const w=reader('orca:abcdef');
  assert.deepEqual(w.steps.map(s=>[s.title,s.state]),[['시험 돌리기','done'],['파일 고치기','running']]);
  assert.doesNotMatch(JSON.stringify(w),/비공개|예전/);
  // 진행 중이던 줄이 끝난 것으로 고쳐지면 그 줄부터만 다시 읽는다.
  assert.equal(state.seen,5);
  db.prepare("UPDATE journal_items SET payload_json=json_set(payload_json,'$.body.state','completed') WHERE item_id='i6'").run();
  add(7,'tool-call',{name:'Read',state:'running',input:{}});
  const next=reader('orca:abcdef');
  assert.deepEqual(next.steps.map(s=>s.state),['done','done','running']);assert.equal(next.total,3);
  assert.equal(reader.turn('orca:abcdef').turnId,'i2');
  assert.equal(toolLabel('이상한도구'),'도구 사용');
});

test('비정상 종료로 남은 진행 표시는 거른다',()=>{
  const read=()=>({turn:{id:'t',at:1000,seq:1},steps:new Map(),plan:[]});
  assert.equal(createWorkReader({read,ended:()=>20000})('villager:abcdef').running,false);
  assert.equal(createWorkReader({read,ended:()=>5000})('villager:abcdef').running,true);
  assert.equal(createWorkReader({read:()=>{throw Error();}})('villager:abcdef').error,'unavailable');
});

test('대화 기록은 새로 생긴 줄만 이어 읽는다',()=>{
  const db=villagerDb([['turnStart',{turnId:'t1'}],call('a','bash',{title:'하나'})]);
  const first=villagerWork(db,'abcdef');assert.equal(first.seen,2);
  assert.equal(villagerWork(db,'abcdef',first),first);
  const put=(seq,[kind,body])=>db.prepare('INSERT INTO talk_events VALUES(?,?,?,?,?)').run('abcdef',seq,seq*1000,kind,JSON.stringify(body));
  db.exec("UPDATE talk_events SET body='깨진 옛 줄' WHERE seq=2"); // 다시 읽으면 실패한다
  put(3,done('a'));put(4,call('b','bash',{title:'둘'}));
  const next=villagerWork(db,'abcdef',first);
  assert.deepEqual([...next.steps.values()].map(s=>[s.title,s.state]),[['하나','done'],['둘','running']]);
  put(5,['turnEnd',{turnId:'t1'}]);assert.equal(villagerWork(db,'abcdef',next).turn,null);
});

test('방법을 고르지 않은 말도 일하는 중이면 대기, 쉬는 중이면 바로',()=>{
  assert.equal(orderMode(undefined,false,{running:true}),'hold');assert.equal(orderMode(undefined,true,{running:false}),'hold');
  assert.equal(orderMode(undefined,false,{running:false}),undefined);assert.equal(orderMode(undefined,false,{running:false,error:'unavailable'}),undefined);
  assert.equal(orderMode('now',true,{}),'now');
});

test('순서 대기: 상태를 모르면 보내지 않고, 처음 확인한 차례가 끝나야 푼다',()=>{
  const m={turn:null},on=id=>({running:true,turnId:id});
  assert.equal(holdReady(m,{running:false,error:'unavailable'}),false);
  assert.equal(holdReady(m,on('t1')),false);assert.equal(holdReady(m,on('t1')),false);
  assert.equal(holdReady(m,on('t2')),true);assert.equal(holdReady({turn:'t1'},{running:false}),true);
});

const human={kind:'instruction',from:'human'};
async function box(over={}){
  const file=join(await mkdtemp(join(tmpdir(),'ob-')),'o.json'),sent=[];
  const options={file,deliver:async m=>{sent.push(m.text);return {status:'saved'};},...over};
  return {file,sent,options,ob:createOutbox(options)};
}
const settle=()=>new Promise(r=>setTimeout(r,20));

test('대기: 하던 일이 끝나야 가고, 다른 전달을 막지 않는다',async()=>{
  let free=false;const {ob,sent}=await box({ready:()=>free});const key='villager:abcdef';
  await ob.add({key,text:'나중 말',villager:human,mode:'hold',turn:'t1'});
  await ob.add({key,text:'보통 말',villager:human});
  await ob.tick();await ob.tick();assert.deepEqual(sent,['보통 말']);
  assert.equal(ob.list(key)[0].tries,0);assert.equal(ob.view()[key][0].mode,'hold');
  free=true;await ob.tick();assert.deepEqual(sent,['보통 말','나중 말']);
});

test('대기 중인 말: 취소·지금 보내기, 보낸 뒤에는 바꿀 수 없다',async()=>{
  const {ob,sent}=await box({ready:()=>false});const key='orca:abcdef';
  const a=await ob.add({key,text:'취소할 말',villager:human,mode:'hold'}),b=await ob.add({key,text:'급한 말',villager:human,mode:'hold'});
  assert.equal((await ob.cancel(a.id)).text,'취소할 말');
  assert.equal((await ob.add({key,text:'급한 말',villager:human,mode:'now'})).id,b.id);
  await ob.tick();await settle();assert.deepEqual(sent,['급한 말']);
  assert.equal(await ob.cancel(b.id),null);assert.equal(await ob.sendNow(b.id),false);
  const work=await ob.add({key,text:'내부 일',villager:{kind:'request',from:'orca:other1'}});
  assert.equal(await ob.cancel(work.id),null);
});

test('접수가 불확실하면 다시 부르지 않고 도착만 확인한다',async()=>{
  for(const mode of ['now','hold']){
    let t=1e6,calls=0,here=false;const failed=[];
    const {ob,file,options}=await box({now:()=>t,mark:()=>7,arrived:m=>here&&m.since===7,onFail:m=>failed.push(m.id),deliver:async()=>{calls++;return {status:'unconfirmed'};}});
    const a=await ob.add({key:'villager:abcdef',text:'한 번만',villager:human,mode});
    await ob.add({key:'villager:abcdef',text:'뒤의 말',villager:human,mode:'hold'});
    await ob.tick();assert.equal(ob.list()[0].state,'checking');
    assert.ok(deliveryDocument(ob,'villager:abcdef',a.id)); // 이미 받은 AI는 내용을 열 수 있어야 한다
    for(let i=0;i<5;i++){t+=20000;await ob.tick();}
    assert.equal(calls,1);assert.equal(failed.length,0);
    // 재시작해도 확인만 이어 간다
    const db=JSON.parse(await readFile(file,'utf8'));db.items[0].state='sending';await writeFile(file,JSON.stringify(db));
    const again=createOutbox(options);await again.load();await again.tick();assert.equal(calls,1);
    t+=130000;await again.tick();assert.equal(again.list()[0].state,'failed');assert.equal(failed.length,1);
    // 늦게 도착한 것이 보이면 다시 보내기를 눌러도 새로 보내지 않는다
    const before=calls;here=true;assert.equal(await again.retry(a.id),true);
    assert.equal(again.list()[0].state,'sent');assert.equal(calls,before);
  }
});

test('보내기 전에 막힌 대기 말은 나중에 다시 보낸다',async()=>{
  let t=1e6;const out=['unavailable','saved'];const {ob}=await box({now:()=>t,deliver:async()=>({status:out.shift()})});
  await ob.add({key:'villager:abcdef',text:'말',villager:human,mode:'hold'});await ob.tick();
  assert.equal(ob.list()[0].state,'waiting');t+=61000;await ob.tick();assert.equal(ob.list()[0].state,'sent');
});

test('같은 요청 번호는 보낸 뒤·취소한 뒤에도 한 건, 새 번호는 새 말',async()=>{
  let hold=false;const {ob,sent}=await box({ready:()=>!hold});const key='villager:abcdef';
  const add=(reqId,mode='now')=>ob.add({key,text:'계속해 주세요',villager:human,mode,reqId});
  const a=await add('request-1');await ob.tick();
  assert.equal((await add('request-1')).id,a.id);await ob.tick();assert.equal(sent.length,1);
  await add('request-2');await ob.tick();assert.equal(sent.length,2);
  hold=true;const c=await add('request-3','hold');await ob.cancel(c.id);
  assert.equal((await add('request-3','hold')).id,c.id);hold=false;await ob.tick();assert.equal(sent.length,2);
  await ob.add({key,text:'다른 말',villager:human});assert.equal((await add('request-3','hold')).id,c.id);
});

test('합쳐진 요청의 번호로 재시도해도 한 번만 보낸다',async()=>{
  for(const cancel of [false,true]){
    let free=false;const {ob,sent,options}=await box({ready:()=>free});const key='villager:abcdef';
    const add=(box,reqId,mode)=>box.add({key,text:'같은 말',villager:human,mode,reqId});
    const a=await add(ob,'request-1','hold');
    assert.equal((await add(ob,'request-2',cancel?'hold':'now')).id,a.id);
    if(cancel)await ob.cancel(a.id);else await ob.tick();
    const again=createOutbox(options);await again.load();free=true; // 재시작 뒤에도 번호가 남는다
    for(const box of [ob,again])for(const id of ['request-1','request-2']){assert.equal((await add(box,id,'now')).id,a.id);await box.tick();}
    assert.equal(sent.length,cancel?0:1);
  }
});

test('불확실한 전달 문서는 확인 중과 늦은 도착을 기다리는 동안만 열린다',()=>{
  const id='11111111-1111-4111-8111-111111111111',key='villager:abcdef',now=1e10;
  const open=x=>!!deliveryDocument({list:()=>[{id,key,documentKind:'direct',mode:'now',text:'말',at:now,result:'unconfirmed',...x}]},key,id,now);
  assert.equal(open({state:'checking'}),true);
  assert.equal(open({state:'failed',doneAt:now-29*60000}),true);
  assert.equal(open({state:'failed',doneAt:now-31*60000}),false);
  assert.equal(open({state:'failed',doneAt:now-20*86400000}),false);
  assert.equal(open({state:'cancelled',doneAt:now}),false);assert.equal(open({state:'waiting'}),false);
  assert.equal(open({state:'failed',doneAt:now,mode:undefined}),false);
});

test('AI에게 보내기: 바쁠 때만 끼어든다',async()=>{
  for(const [state,now,want] of [['running',true,'steer'],['running',false,'queue'],['idle',true,'resume']]){
    let mode;const send=createConversationSender({cli:'x',target:'abcdef',getState:async()=>state,latestSequence:()=>1,wasSaved:()=>false,wait:async()=>{},
      run:async(_,args)=>{mode=args[1];return {stdout:'{"status":"running"}'};}});
    const r=await send({id:crypto.randomUUID(),text:'말',now});
    assert.equal(mode,want);if(want==='steer')assert.equal(r.status,'accepted');
  }
});
