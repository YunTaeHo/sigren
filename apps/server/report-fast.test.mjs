import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createOutbox} from './outbox.mjs';
import {createWatches} from './watches.mjs';
import {createReports} from './team-context.mjs';

const key='orca:mockworker',from='villager:mockrequester';
async function fixture(t){
 const dir=await mkdtemp(join(tmpdir(),'report-fast-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 return name=>join(dir,name);
}

test('저장 직후 일치하는 결과만 전달함에 들어가고 누락분은 주기 검사로 복구',async t=>{
 const file=await fixture(t);
 let clock=1000;
 const now=()=>++clock;
 const box=createOutbox({file:file('box'),now,deliver:async()=>({status:'accepted'})});
 const watches=createWatches({file:file('w'),now,send:async()=> 'sent-id',sendState:()=> 'sent',
  wake:(key,text,villager)=>box.add({key,text,villager}),reportOf:k=>reports.view()[k]});
 let saved=0;
 const reports=createReports({file:file('r'),now,onSaved:async(k,r)=>{
  const disk=JSON.parse(await readFile(file('r'),'utf8'));
  if(disk.items[k].at===r.at)saved++;
  await watches.reportSaved(k,r);
 }});
 const ask=text=>watches.add({kind:'ask',key:from,to:key,text});
 const a=await ask('첫 일'),b=await ask('둘째 일');
 const result='[부탁 '+a.id.slice(0,8)+'] 첫 결과';
 await reports.set({key:from,result});
 await reports.set({key,result:'관계없는 보고'});
 await reports.set({key,result:''});
 assert.equal(box.list().length,0);
 await reports.set({key,result});
 assert.equal(saved,3);
 assert.deepEqual(box.list().map(m=>m.watchId),[a.id]);
 await reports.set({key,result});
 await watches.tick();
 assert.equal(box.list().length,1);
 reports.view()[key]={at:now(),re:b.id,result:'누락분'};
 await watches.tick();
 assert.deepEqual(box.list().map(m=>m.watchId),[a.id,b.id]);
});

test('즉시 처리와 주기 검사 겹침 양방향 및 재로딩에도 한 번만 전달',async t=>{
 const file=await fixture(t);
 for(const first of [true,false]){
  let report,n=0;
  const open=()=>createWatches({file:file(String(first)),now:()=>100,send:async()=> 'id',
   reportOf:()=>report,wake:async()=>{n++;await new Promise(r=>setImmediate(r));}});
  const w=open();
  const {id}=await w.add({kind:'ask',key:from,to:key,text:'검사'});
  report={at:101,result:'끝',re:id};
  await Promise.all(first?[w.reportSaved(key,report),w.tick()]:[w.tick(),w.reportSaved(key,report)]);
  await open().tick();
  assert.equal(n,1);
 }
});

test('전송 전 조회 실패만 5초에 재확인하고 뒤의 말은 순서를 지킨다',async t=>{
 const file=await fixture(t);
 t.mock.timers.enable({apis:['setTimeout','Date'],now:10000});
 const calls=[],sent=[];
 const lookup=async()=>{calls.push(Date.now());return calls.length===1?{status:'lookup_failed'}:null;};
 const finished=Promise.withResolvers();
 const box=createOutbox({file:file('o'),onChange:m=>{if(m?.state==='sent')finished.resolve();},
  deliver:async m=>{
   const fail=await lookup();
   if(fail)return fail;
   sent.push(m.text);return {status:'accepted'};
  }});
 await box.add({key,text:'첫째'});await box.add({key,text:'둘째'});
 await box.tick();t.mock.timers.tick(4999);await box.tick();
 assert.equal(calls.length,1);
 t.mock.timers.tick(1);await finished.promise;
 assert.deepEqual(calls,[10000,15000]);assert.deepEqual(sent,['첫째']);
 await box.tick();assert.deepEqual(sent,['첫째','둘째']);
});

test('전달함 저장 응답을 놓쳐도 다음 주기에 같은 결과를 두 번 넣지 않는다',async t=>{
 const file=await fixture(t);
 const box=createOutbox({file:file('box'),deliver:async()=>({status:'accepted'})});
 let report,attempts=0;
 const w=createWatches({file:file('w'),now:()=>100,send:async()=> 'id',reportOf:()=>report,
  wake:async(key,text,villager)=>{
   await box.add({key,text,villager});
   if(++attempts===1)throw Error('저장 응답 누락');
  }});
 const {id}=await w.add({kind:'ask',key:from,to:key,text:'검사'});
 report={at:101,result:'결과',re:id};
 await w.reportSaved(key,report);
 await box.tick();
 report={at:102,result:'같은 부탁의 후속 보고',re:id};
 await w.tick();await w.tick();
 assert.equal(attempts,2);assert.equal(box.list().length,1);
 assert.equal((await w.all())[0].state,'fired');
});

test('2분 조회 장애 뒤 첫 말만 전달하고 다음 말은 순서를 지킨다',async t=>{
 const file=await fixture(t);
 let clock=0;
 const lookup=[],sent=[],failed=[];
 const options={file:file('queue'),now:()=>clock,autoRetry:false,onFail:m=>failed.push(m.id),
  deliver:async m=>{
   lookup.push(clock);
   if(clock<120000)return {status:'lookup_failed'};
   sent.push(m.text);return {status:'accepted'};
  }};
 let box=createOutbox(options);
 const first=await box.add({key,text:'첫째'});
 await box.add({key,text:'둘째'});
 for(;clock<=135000;clock+=5000){
  if(clock===60000)box=createOutbox(options);
  await box.tick();
 }
 assert.deepEqual(lookup,[0,5000,10000,15000,45000,75000,105000,135000]);
 assert.deepEqual(sent,['첫째']);assert.equal(box.list()[0].tries,1);
 assert.equal(box.list()[0].id,first.id);
 await box.tick();assert.deepEqual(sent,['첫째','둘째']);assert.deepEqual(failed,[]);
});

test('15분 넘는 조회 장애는 한 번만 알리고 직접 재시도하면 새로 센다',async t=>{
 const file=await fixture(t);
 let clock=0;
 const failed=[];
 const box=createOutbox({file:file('q'),autoRetry:false,now:()=>clock,
  deliver:async()=>({status:'lookup_failed'}),onFail:()=>failed.push(clock)});
 const a=await box.add({key,text:'조회 확인'});
 for(;clock<=1000000;clock+=5000)await box.tick();
 assert.deepEqual(failed,[915000]);assert.equal(a.state,'failed');
 await box.retry(a.id);await box.tick();
 assert.equal(a.state,'waiting');assert.equal(a.nextAt,clock+5000);
});

for(const status of ['unconfirmed','error']){
 test('일반 말 '+status+' 뒤에는 재발송 없이 도착만 확인하고 다음 말을 보낸다',async t=>{
  const file=await fixture(t);
  let clock=0;
  const calls=[],failed=[];
  const options={file:file('q'),now:()=>clock,mark:()=>12,
   arrived:m=>m.since===12&&clock>=90000,onFail:m=>failed.push(m.id),
   deliver:async m=>{calls.push(m.text);if(m.text==='뒤')return {status:'saved'};
    if(status==='error')throw Error('timeout');return {status};}};
  const box=createOutbox(options);
  await box.add({key,text:'앞'});await box.add({key,text:'뒤'});
  await box.tick();assert.equal(box.list()[0].state,'checking');
  const again=createOutbox(options);
  clock=89000;await again.tick();assert.deepEqual(calls,['앞']);
  clock=90000;await again.tick();assert.deepEqual(calls,['앞','뒤']);
  assert.deepEqual(again.list().map(m=>m.state),['sent','sent']);assert.deepEqual(failed,[]);
 });
}

test('일반 말의 도착이 끝내 확인되지 않으면 2분 뒤 한 번만 알린다',async t=>{
 const file=await fixture(t);
 let clock=0,calls=0;
 const failed=[];
 const box=createOutbox({file:file('q'),now:()=>clock,mark:()=>0,arrived:()=>false,
  deliver:async()=>{calls++;return {status:'unconfirmed'};},onFail:()=>failed.push(clock)});
 await box.add({key,text:'일반 전달'});
 await box.tick();clock=119999;await box.tick();assert.deepEqual(failed,[]);
 clock++;await box.tick();clock+=300000;await box.tick();
 assert.deepEqual(failed,[120000]);assert.equal(calls,1);
});

test('폰과 배정용 1회 전달은 확인 대기나 자동 재전송 없음',async t=>{
 const file=await fixture(t);
 for(const prefix of ['phone-','route-']){
  let clock=0,calls=0;
  const box=createOutbox({file:file(prefix),now:()=>clock,deliver:async()=>{calls++;return {status:'unconfirmed'};}});
  await box.add({key,text:'한 번',dedupKey:prefix+'test'});
  await box.tick();assert.equal(box.list()[0].state,'failed');
  clock+=1e6;await box.tick();assert.equal(calls,1);
 }
});

test('순서 대기의 조회 실패는 일반 재시도 한도를 소진하지 않고 지금 보내기는 그대로 한 번만 시도',async t=>{
 const file=await fixture(t);
 let clock=0;
 const box=createOutbox({file:file('hold'),autoRetry:false,now:()=>clock,
  deliver:async()=>({status:clock<45000?'lookup_failed':'unavailable'})});
 const hold=await box.add({key,text:'기다림',mode:'hold'});
 const immediate=await box.add({key:from,text:'지금',mode:'now'});
 for(clock of [0,5000,10000,15000,45000])await box.tick();
 assert.equal(immediate.state,'failed');assert.equal(immediate.tries,1);
 assert.equal(hold.state,'waiting');assert.equal(hold.tries,1);
 assert.equal(hold.nextAt,105000);
});

test('안내 저장 중 전송 주기가 겹쳐도 저장 실패를 성공으로 보지 않는다',async t=>{
 const file=await fixture(t);
 const {mkdir,rmdir}=await import('node:fs/promises');
 let sends=0;
 const box=createOutbox({file:file('q'),deliver:async()=>{sends++;return {status:'accepted'};}});
 await box.load();
 await mkdir(file('q.tmp'));
 const notice={key,text:'실패 안내',villager:{kind:'notice'},reqId:'notice-1'};
 const results=await Promise.allSettled([box.add(notice),box.add(notice),box.tick()]);
 assert.deepEqual(results.map(x=>x.status),['rejected','rejected','fulfilled']);
 assert.equal(box.list().length,0);
 await rmdir(file('q.tmp'));
 await box.add(notice);await box.tick();await box.tick();
 assert.equal(sends,1);assert.equal(box.list()[0].state,'sent');
});

test('전송 직전 저장 실패는 보내는 중에 멈추지 않고 복구 뒤 순서대로 한 번씩 보낸다',async t=>{
 const file=await fixture(t);
 const {mkdir,rmdir}=await import('node:fs/promises');
 const sent=[];
 const box=createOutbox({file:file('q'),deliver:async m=>{sent.push(m.text);return {status:'accepted'};}});
 await box.add({key,text:'첫 안내',villager:{kind:'notice'}});
 await box.add({key,text:'둘째 안내',villager:{kind:'notice'}});
 await mkdir(file('q.tmp'));
 await assert.rejects(box.tick());
 assert.deepEqual(box.list().map(m=>[m.state,m.tries]),[['waiting',0],['waiting',0]]);
 await rmdir(file('q.tmp'));
 await box.tick();await box.tick();await box.tick();
 assert.deepEqual(sent,['첫 안내','둘째 안내']);
});
