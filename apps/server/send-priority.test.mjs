import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createOutbox} from './outbox.mjs';
import {limits,firstBatch,topic} from './send-priority.mjs';
import {batchWire,documentParts} from './delivery-document.mjs';

async function setup(t,provider='orca'){
 const dir=await mkdtemp(join(tmpdir(),'priority-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const key=provider+':example',sent=[],closed=new Set();
 const f={key,sent,closed,time:100,turn:{running:true},status:'accepted'};
 const opts={file:join(dir,'box'),now:()=>f.time,autoRetry:false,turnOf:()=>f.turn,needed:m=>!closed.has(m.id),
   deliver:async(m,batch)=>{
    const raw=batchWire(batch,m.mode==='now','파일 살펴보기');
    const parts=documentParts(raw,new Map(batch.map(x=>[x.id,x])));
    sent.push({text:batch.map(x=>x.text),ids:parts.map(x=>x.id),raw,mode:m.mode});
    return {status:f.status};
   }};
 f.restart=async()=>{f.box=createOutbox(opts);await f.box.load();};
 await f.restart();
 f.add=(text,type='human',more={})=>f.box.add({key,text,villager:type==='human'?{kind:'instruction',from:'human'}:{kind:'request',ackOnly:type==='notice'},...more});
 f.tick=()=>f.box.tick();
 return f;
}
for(const p of ['orca','villager']){
 test(p+' 바쁜 동안 AI 5건 대기 후 대표 먼저 한 건만',async t=>{
  const f=await setup(t,p);
  for(let i=0;i<5;i++){await f.add('AI'+i,'ai');await f.tick();}
  const m=await f.add('대표');await f.tick();assert.equal(f.sent.length,0);
  f.time+=limits.long;
  assert.equal(f.box.view()[f.key].find(x=>x.id===m.id).longWait,true);
  f.time=200;f.turn={running:false};await Promise.all([f.tick(),f.tick()]);
  assert.deepEqual(f.sent.map(x=>x.text),[['대표']]);
 });
 test(p+' 조회 재시도보다 지금 보내기 우선, 같은 부탁만 묶고 원문 보존',async t=>{
  const f=await setup(t,p);f.turn={running:false};f.status='lookup_failed';
  await f.add('오래된 부탁','ai');await f.tick();f.turn={running:true};f.status='accepted';
  const a=await f.add('[부탁 a] 첫 말','human',{mode:'hold'});
  await f.add('[부탁 b] 다른 말','human');
  const b=await f.add('[부탁 a] 둘째 말','human',{mode:'now'});
  await f.tick();assert.deepEqual(f.sent[1].ids,[a.id,b.id]);assert.equal(f.sent[1].mode,'now');
  assert.match(f.sent[1].raw,/하던 일은 파일 살펴보기/);
  assert.equal(f.box.list().filter(x=>x.state==='waiting').length,2);
 });
 test(p+' 10분 이상 대기한 부탁과 받음 전용 2개, 연속 긴급 중 4·8번째 차례 확보',async t=>{
  const f=await setup(t,p);
  const a=await f.add('부탁','ai'),b=await f.add('안내1','notice'),c=await f.add('안내2','notice');
  f.time+=limits.age;f.turn={running:false};
  for(let i=0;i<8;i++){
   await f.add('보통'+i);await f.add('긴급'+i,'human',{mode:'now'});
   if(i===3){
    const view=f.box.view()[f.key];
    assert.equal(view.find(x=>x.id===a.id).queuePosition,1);
    assert.equal(view.find(x=>x.id===b.id).queuePosition,5);
   }
   await f.tick();
  }
  assert.deepEqual(f.sent.map(x=>x.text),[['긴급0'],['긴급1'],['긴급2'],['부탁'],['긴급3'],['긴급4'],['긴급5'],['안내1','안내2']]);
  assert.deepEqual(f.sent[7].ids,[b.id,c.id]);
 });
 test(p+' 끝난 부탁만 취소하고 재기동 뒤 대표 말 누락·중복 없음',async t=>{
  const f=await setup(t,p);
  for(const kind of ['ai','human'])f.closed.add((await f.add(kind,kind)).id);
  await f.add('다음');await f.tick();await f.restart();
  assert.equal(f.box.list()[0].result,'obsolete');
  f.turn={running:false};await f.tick();await f.restart();await f.tick();await f.tick();
  assert.deepEqual(f.sent.map(x=>x.text),[['human'],['다음']]);
 });
 test(p+' 상태 미확인 2분 경계 보존',async t=>{
  const f=await setup(t,p);f.turn={error:true,running:false};
  await f.add('일반');await f.tick();f.time+=119999;await f.restart();await f.tick();
  assert.equal(f.sent.length,0);f.time++;await f.tick();assert.equal(f.sent.length,1);
 });
}
test('같은 보고와 부탁만 연결, 알림은 AI 줄까지만 승격',()=>{
 const row={source:'human',text:'[보고에 답장 · 2026-12-22 12:00:10] 「제목」\n가'};
 assert.equal(topic(row),topic({...row,text:row.text+'나'}));
 assert.equal(topic({...row,text:'[부탁 12345678] 확인'}),'부탁:12345678');
 const notice={source:'work',ackOnly:true,at:0},ask={source:'work',at:1};
 assert.equal(firstBatch([notice,ask],limits.age)[0],notice);
 const human={...row,at:100};
 assert.equal(firstBatch([notice,human],limits.age*2)[0],human);
});
test('몫 보장 대상이 조회 재시도를 기다리는 동안 긴급 전달',()=>{
 const t=1e6,ai={source:'work',at:0,skips:3,nextAt:t+30000},now={source:'human',mode:'now',at:t,text:'긴급'};
 assert.deepEqual(firstBatch([ai,now],t),[now]);
});
test('AI 인계 직전에 바빠지면 내부 queue에 넣지 않고 다음 차례 재시도',async()=>{
 const {createConversationSender}=await import('./villager-conversation-send.mjs');
 let state='running';const calls=[];
 const send=createConversationSender({target:'mock',getState:async()=>state,latestSequence:()=>3,wasSaved:()=>true,
  run:async(_,args)=>{calls.push(args[1]);return {stdout:'{}'};}});
 const body={text:'확인',id:'11111111-1111-1111-1111-111111111111',idleOnly:true};
 assert.equal((await send(body)).status,'deferred');assert.deepEqual(calls,[]);
 state='idle';assert.equal((await send(body)).status,'saved');assert.deepEqual(calls,['resume']);
});
test('Orca 혼합 입력은 안내를 제거한 뒤 각 원문과 전달 번호를 대조',async t=>{
 const f=await setup(t);
 const a=await f.add('일반'),b=await f.add('긴급','human',{mode:'now'});
 const map=new Map([[a.id,a],[b.id,b]]);
 for(const [x,y] of [[a,b],[b,a]]){
  const wire='Queued #1\n\n'+batchWire([x],x===b)+'\n\n---\n\nQueued #2\n\n'+batchWire([y],y===b);
  assert.deepEqual(documentParts(wire,map),[x,y]);
 }
});
test('바쁜 동안 몫을 미루고 쉬는 첫 차례에 보장, 대기 횟수는 재시작 후 유지',async t=>{
 const f=await setup(t);await f.add('오래된 일','ai');f.time+=limits.age;
 for(let i=0;i<4;i++){await f.add('급함'+i,'human',{mode:'now'});await f.tick();}
 assert.equal(f.sent.length,4);await f.restart();f.turn={running:false};
 await f.add('새 긴급','human',{mode:'now'});await f.tick();
 assert.deepEqual(f.sent.at(-1).text,['오래된 일']);
});
test('받음만 필요한 묶음은 인계가 불확실하면 재시작 뒤에도 재발송하지 않는다',async t=>{
 const f=await setup(t);f.turn={running:false};f.status='unconfirmed';
 await f.add('받음1','notice');await f.add('받음2','notice');
 await f.tick();await f.restart();f.time+=120001;await f.tick();await f.tick();
 assert.equal(f.sent.length,1);assert.deepEqual(f.box.list().map(m=>m.state),['failed','failed']);
});
