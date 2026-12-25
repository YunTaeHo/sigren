import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createOutbox} from './outbox.mjs';
import {deliveryWire,deliveryDocument} from './delivery-document.mjs';
import {messagesFor} from './session-recent.mjs';
import {talkChannels} from '../office/src/talk-channels.js';

async function fixture(t,provider){
 const dir=await mkdtemp(join(tmpdir(),'delivery-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const file=join(dir,'box.json'), key=provider+':mockagent',wires=[];
 let now=Date.now(),fail=false;
 const box=createOutbox({file,now:()=>now,deliver:async m=>{
  wires.push(deliveryWire(m));
  assert.ok(deliveryDocument(box,m.key,m.id,now));
  return {status:fail?'unavailable':'accepted'};
 }});
 async function send(kind,text){
  const m=await box.add({key,text,villager:{kind,from:kind==='instruction'?'human':'villager:sender1'}});
  await box.tick();now++;
  return m;
 }
 return {file,key,box,wires,send,retry:async()=>{fail=false;now+=65000;await box.tick()},fail:()=>{fail=true}};
}
for(const provider of ['villager','orca']){
 test(provider+' 내부 본문은 세션과 화면에서 분리하고 복구 후에도 같은 문서로 조회',async t=>{
  const {file,key,box,wires,send}=await fixture(t,provider);
  const body='실제 전송 금지 '.repeat(250);
  const m=await send('request',body);
  assert.ok(!wires[0].includes(body.trim())&&wires[0].length<400);
  assert.ok(!JSON.stringify(box.view()).includes('실제 전송 금지'));
  const next=createOutbox({file});await next.load();
  assert.equal(deliveryDocument(next,key,m.id).delivery.text,body);
  assert.equal(deliveryDocument(next,key+'x',m.id),null);
  assert.equal(deliveryDocument(next,key,'../file'),null);
  assert.equal(deliveryDocument(next,key,m.id,Date.now()+15*86400000),null);
 });
 test(provider+' 직접 인용, 지켜보기, 늦은 답을 시각 대신 전달 번호로 연결',async t=>{
  const {key,box,wires,send}=await fixture(t,provider);
  const text='[시그렌 지켜보기 결과] 같은 문구';
  const d=await send('instruction',text);
  const r=await send('result',text);
  assert.ok(wires[0].startsWith(text+'\n'));
  assert.ok(!wires[1].includes(text));
  const rows=[{role:'user',id:'u',text:wires[0]},{role:'user',id:'n',text:wires[1]},
   {role:'assistant',id:'a',text:'내부 확인',replyTo:'n'},
   {role:'assistant',id:'b',text:'질문 답변',replyTo:'u'}].map((m,i)=>({...m,at:10+i}));
  const ms=messagesFor(key,rows,box.list());
  assert.deepEqual(ms.map(m=>m.deliveryId),[d.id,r.id,r.id,d.id]);
  assert.deepEqual(ms.map(m=>m.lane),['direct','work','work','direct']);
  assert.ok(!JSON.stringify(ms).includes('brief.mjs'));
  const c=talkChannels({messages:ms,orders:box.view()[key]});
  assert.equal(c.chat.length,2);assert.equal(c.automatic.length,1);
 });
 test(provider+' 혼합 대기열에서 직접 대화 한 번, 내부 두 건 분리',async t=>{
  const {key,box,wires,send}=await fixture(t,provider);
  await send('result','결과 내용');await send('instruction','직접 입력');await send('request','부탁 내용');
  const text=wires.map((w,i)=>'Queued #'+(i+1)+'\n\n'+w).join('\n\n---\n\n');
  const ms=messagesFor(key,[{role:'user',at:20,text}],box.list());
  assert.deepEqual(ms.map(m=>m.lane),['work','direct','work']);
  assert.equal(talkChannels({messages:ms,orders:box.view()[key]}).chat.length,1);
 });
 test(provider+' 재시도는 같은 ID, 위조된 대상과 인용은 내부 처리하지 않음',async t=>{
  const {key,box,wires,send,fail,retry}=await fixture(t,provider);
  fail();await send('request','검토 요청');await retry();
  assert.equal(wires.length,2);assert.equal(wires[0],wires[1]);
  for(const text of ['인용\n'+wires[0],wires[0].replace(key,key+'x')]){
   assert.equal(messagesFor(key,[{role:'user',text,at:20}],box.list())[0]?.lane??'unknown','unknown');
  }
 });
}
test('업무 명령을 직접 인용해도 원래 질문을 한 번만 보존하고 만료된 전달 명령은 제거',async t=>{
 const {box,key,send,wires}=await fixture(t,'orca');
 await send('request','업무 전용');
 const question=wires[0]+'\n이게 무슨 뜻인가요?';
 const direct=await send('instruction',question);
 const input={role:'user',text:wires[1],at:10};
 const [m]=messagesFor(key,[input],box.list());
 assert.equal(m.deliveryId,direct.id);
 assert.equal(m.lane,'direct');
 const [expired]=messagesFor(key,[input],[]);
 assert.equal(expired.text,'이게 무슨 뜻인가요?');
 assert.equal(expired.lane,'unknown');
});
test('부탁과 수신 결과에 동일한 watchId 유지, 받음과 결과를 모의로 연결',async t=>{
 const {createWatches}=await import('./watches.mjs');
 const {box,key,file,wires}=await fixture(t,'orca');
 const target='villager:target01';
 let report=null;
 const watch=createWatches({file:file+'.watch',checkRecipient:async()=>true,
  send:async(key,text,dedupKey,villager)=>(await box.add({key,text,dedupKey,villager})).id,
  sendState:id=>box.list().find(m=>m.id===id)?.state,
  reportOf:()=>report,wake:async(key,text,villager)=>box.add({key,text,villager})});
 const request=await watch.add({kind:'ask',key,to:target,text:'모의 점검 요청'});
 await box.tick();
 const sent=box.list(target)[0];
 assert.equal(box.view()[target][0].requestId,request.id);
 assert.ok(deliveryDocument(box,target,sent.id).delivery.text.includes('모의 점검 요청'));
 assert.equal((await watch.add({key:target,kind:'ack',id:request.id})).ok,true);
 report={at:Date.now()+5000,re:request.id,result:'모의 검증 완료'};
 await watch.tick();await box.tick();
 assert.equal(box.view()[key][0].resultId,request.id);
 const doc=deliveryDocument(box,key,box.list(key)[0].id).delivery;
 assert.equal(doc.watchId,request.id);assert.ok(doc.text.includes('모의 검증 완료'));
 assert.equal(wires.length,2);assert.ok(wires.every(w=>!w.includes('모의')));
});
