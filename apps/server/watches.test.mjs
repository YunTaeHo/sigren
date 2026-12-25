import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createWatches,recipientIndex,createRecipientCheck} from './watches.mjs';

test('시간이 지나면 시간 초과로 깨우고, 모르는 종류와 잘못된 번호는 받지 않는다',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'w-'));let t=1000;const woke=[];
 const w=createWatches({file:join(dir,'w.json'),now:()=>t,send:async()=>'box1',sendState:()=>'sent',wake:async(k,x)=>woke.push(x)});
 const key='villager:Session000000005',to='villager:Session000000010';
 await w.add({key,kind:'ask',to,text:'확인',hours:1});
 await w.tick();assert.equal(woke.length,0);
 t=3000+3600001;await w.tick();assert.equal(woke.length,1);assert.match(woke[0],/시간 초과/);
 assert.equal((await w.add({key:'bad',kind:'ask',to,text:'확인'})).error,'invalid_key');
 for(const kind of ['pr','session'])assert.equal((await w.add({key,kind,to,text:'확인'})).error,'invalid_kind');
});

test('부탁: 보내고, 받음 표시, 상대 보고가 오면 부탁한 쪽을 깨운다',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'w-'));let t=1000;const woke=[];const sent=[];let st='waiting';let rep=null;
 const w=createWatches({file:join(dir,'w.json'),now:()=>t,wake:async(k,x)=>woke.push([k,x]),
  send:async(to,text)=>{sent.push([to,text]);return 'ob1';},sendState:()=>st,reportOf:()=>rep});
 const r=await w.add({key:'villager:Session000000006',kind:'ask',to:'villager:Session000000011',text:'행사 준비 자료 조사'});
 assert.equal(r.ok,true);assert.equal(sent[0][0],'villager:Session000000011');assert.match(sent[0][1],/부탁/);
 st='sent';t=2000;await w.tick();assert.equal(woke.length,0);assert.ok((await w.list())[0].received);
 rep={at:2900,result:'다른 일 보고',why:'',ask:''};t=2950;await w.tick();assert.equal(woke.length,0);
 rep={at:3000,result:`[부탁 ${(await w.list())[0].id.slice(0,8)}] 근거 3개 찾음`,why:'법령',ask:'',hist:[{at:2900,result:'다른 일 보고'}]};t=3500;await w.tick();
 assert.equal(woke.length,1);assert.equal(woke[0][0],'villager:Session000000006');assert.match(woke[0][1],/근거 3개/);
 assert.equal((await w.add({key:'villager:Session000000006',kind:'ask',to:'villager:Session000000006',text:'x'})).error,'invalid_to');
});

test('넘긴 일 표시: 자료 위치·받음·결과가 양쪽 맥락에 보인다',async()=>{
 const {createWatches,handoffView}=await import('./watches.mjs');
 const dir=await (await import('node:fs/promises')).mkdtemp((await import('node:os')).tmpdir()+'/hw-');
 let t=1000,rep=null;const sent=[];
 const w=createWatches({file:dir+'/w.json',now:()=>t,wake:async()=>{},send:async(to,text)=>{sent.push(text);return 'o1';},sendState:()=>'sent',reportOf:()=>rep});
 const A='villager:aaaaaaaa',B='villager:bbbbbbbb';
 const r=await w.add({key:A,kind:'ask',to:B,text:'도구 이름 실측',file:'/x/인계.md'});
 assert.ok(r.ok);assert.match(sent[0],/자료 위치: \/x\/인계\.md/);assert.match(sent[0],/"kind":"ack"/);
 let v=handoffView(await w.all(),A);assert.equal(v.out[0].status,'전달 대기');assert.equal(v.out[0].file,'/x/인계.md');
 await w.tick();v=handoffView(await w.all(),A);assert.equal(v.out[0].status,'전달됨 · 받음 대기');
 assert.equal(handoffView(await w.all(),B).in.length,1);
 assert.equal((await w.add({key:A,kind:'ack',id:r.id})).error,'not_yours');
 assert.ok((await w.add({key:B,kind:'ack',id:r.id})).ok);
 v=handoffView(await w.all(),A);assert.equal(v.out[0].status,'받음');
 rep={at:1900,result:'다른 일',why:'',ask:''};t=2000;await w.tick();assert.equal(handoffView(await w.all(),A).out[0].status,'받음');
 rep={at:2100,result:`[부탁 ${r.id.slice(0,8)}] 루틴 만듦`,why:'',ask:''};t=2500;await w.tick();
 v=handoffView(await w.all(),A);assert.equal(v.out[0].status,'결과 옴');assert.equal(handoffView(await w.all(),B).in.length,0);
});

test('없는 세션은 일반·근거형 부탁 모두 즉시 거절하고 우체통과 장부에 남기지 않는다',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'recipient-'));
 const sent=[];
 const w=createWatches({file:join(dir,'w.json'),checkRecipient:async()=>false,send:async(...a)=>sent.push(a)});
 const key='orca:sender01';
 for(const to of ['villager:absent01','orca:absent01']){
  for(const req of [{key,kind:'ask',to,text:'확인 부탁'},{v:1,kind:'ask',src:key,dst:to,goal:'확인 부탁',ban:[],unk:[]}]){
   const r=await w.add(req);
   assert.equal(r.status,404);
   assert.equal(r.message,'받는 세션 없음');
  }
 }
 assert.equal(sent.length,0);
 assert.deepEqual(await w.all(),[]);
 assert.deepEqual(await (await import('node:fs/promises')).readdir(dir),[]);
});

test('받는 쪽 확인은 제공자별로 분리하고 쉬는 세션은 살리되 사라지면 바로 거절한다',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'recipient-'));
 const sent=[],calls=[];
 let rows=[{sessionId:'ses_waiting1',status:'idle'},{id:'removed1',archived:true}];
 const checkRecipient=createRecipientCheck(async provider=>{
  calls.push(provider);
  return recipientIndex(provider,provider==='villager'?rows:[{orcaSessionId:'removed1',status:'done'}],{});
 });
 assert.deepEqual(await Promise.all(['villager:waiting1','villager:removed1','orca:removed1'].map(checkRecipient)),[true,false,true]);
 assert.deepEqual(calls,['villager','orca']);
 const w=createWatches({file:join(dir,'w.json'),checkRecipient,send:async to=>sent.push(to)});
 const request={key:'orca:sender01',kind:'ask',to:'villager:waiting1',text:'점검 부탁'};
 const first=await w.add(request);
 assert.ok(first.id);
 rows=[];
 assert.equal((await w.add(request)).status,404);
 assert.ok((await w.add({kind:'ack',key:request.to,id:first.id})).ok);
 assert.deepEqual(sent,[request.to]);
 assert.equal((await w.all()).length,1);
 assert.equal(calls.length,4);
});

test('목록이 잘렸거나 조회가 실패하면 거절하지 않고 받아 전달함에 넘긴다',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'recipient-'));
 const sent=[];
 const lookups=[()=>{throw Error('offline')},()=>({reason:'unavailable'}),
  ()=>recipientIndex('orca',[],{result:{data:{truncated:true}}}),()=>recipientIndex('orca',[{}],{})];
 const checkRecipient=createRecipientCheck(()=>lookups.shift()());
 const w=createWatches({file:join(dir,'w.json'),checkRecipient,send:async to=>{sent.push(to);return 'box'+sent.length;}});
 while(lookups.length){
  const r=await w.add({key:'villager:sender01',kind:'ask',to:'orca:missing1',text:'확인'});
  assert.ok(r.id);
 }
 assert.equal(sent.length,4);
 assert.equal((await w.all()).length,4);
});

test('10분 넘게 못 읽은 부탁은 맡긴 쪽에 한 번만 알린다',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'nudge-'));const M=60000;let t=1e12;const woke=[];
 const w=createWatches({file:join(dir,'w.json'),now:()=>t,loadWorker:async()=>null,send:async()=>'box1',sendState:()=>'sent',
  wake:async(key,text,villager)=>woke.push({key,text,kind:villager.kind})});
 await w.add({key:'villager:sender01',kind:'ask',to:'villager:worker01',text:'화면 반영'});
 await w.tick();t+=9*M;await w.tick();assert.equal(woke.length,0);
 t+=2*M;await w.tick();await w.tick();t+=60*M;await w.tick();
 assert.equal(woke.length,1);assert.equal(woke[0].key,'villager:sender01');assert.equal(woke[0].kind,'notice');
 assert.equal((await w.all())[0].state,'watching');
});

test('읽고도 결과 없이 쉬는 담당자에게만 한 번 알리고 일하는 중이나 남을 기다리는 중이면 두지 않는다',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'nudge-'));const M=60000;let t=1e12,idle=null;const woke=[];const B='villager:worker01';
 const w=createWatches({file:join(dir,'w.json'),now:()=>t,loadWorker:async()=>idle,send:async()=>'box1',sendState:()=>'sent',
  wake:async(key,text,villager)=>woke.push({key,text,kind:villager.kind})});
 const a=await w.add({key:'villager:sender01',kind:'ask',to:B,text:'화면 반영'});
 await w.add({key:B,kind:'ack',id:a.id});await w.add({key:B,kind:'start',id:a.id});
 t+=21*M;await w.tick();assert.equal(woke.length,0,'일하는 중');
 idle={slots:1};const sub=await w.add({key:B,kind:'ask',to:'villager:helper01',text:'나눠 맡김',receiptOnly:true});
 t+=6*M;await w.tick();assert.equal(woke.length,0,'남을 기다리는 중');
 (await w.all()).find(x=>x.id===sub.id).state='fired';
 await w.tick();await w.tick();t+=60*M;await w.tick();
 assert.equal(woke.length,1);assert.equal(woke[0].key,B);assert.match(woke[0].text,new RegExp('부탁 '+a.id.slice(0,8)));
 const old=await w.add({key:'villager:sender01',kind:'ask',to:B,text:'오래된 일',hours:72});await w.add({key:B,kind:'ack',id:old.id});
 t+=25*60*M;await w.tick();assert.equal(woke.filter(x=>x.key===B).length,1,'하루 지난 것은 새로 알리지 않음');
});

test('늦음 알림 뒤에 온 실제 결과도 전달함에서 버리지 않고, 같은 사람에게 간 여러 건은 한 통으로 묶는다',async()=>{
 const {createOutbox}=await import('./outbox.mjs');const dir=await mkdtemp(join(tmpdir(),'nudge-'));const M=60000;let t=1e12,calls=0;
 const box=createOutbox({file:join(dir,'o.json'),now:()=>t,autoRetry:false,deliver:async()=>({status:'accepted'})});
 const w=createWatches({file:join(dir,'w.json'),now:()=>t,loadWorker:async()=>{calls++;return {slots:1};},
  send:async(key,text,dedupKey,villager)=>(await box.add({key,text,dedupKey,villager})).id,sendState:id=>box.list().find(m=>m.id===id)?.state,
  wake:async(key,text,villager,dedupKey)=>{await box.add({key,text,villager,dedupKey,label:text.slice(0,80)});}});
 const ids=[];for(let i=0;i<10;i++)ids.push((await w.add({key:'villager:sender01',kind:'ask',to:'villager:worker01',text:'할 일 '+i})).id);
 for(let i=0;i<10;i++)await box.tick();await w.tick();t+=11*M;await w.tick();
 const mine=()=>box.list('villager:sender01');assert.equal(mine().length,1);
 await w.add({key:'villager:worker01',kind:'ack',id:ids[0]});
 await w.reportSaved('villager:worker01',{at:t+1,result:'[부탁 '+ids[0].slice(0,8)+'] 끝'});
 assert.equal(mine().length,2);assert.match(mine()[1].text,/부탁 결과/);
 for(const id of ids.slice(1))await w.add({key:'villager:worker01',kind:'ack',id});
 calls=0;t+=21*M;await w.tick();assert.equal(calls,1);
 assert.equal(box.list('villager:worker01').filter(m=>/결과가 아직 없습니다/.test(m.text)).length,1);
});

test('전달 실패 안내를 저장하지 못하면 다음 차례에 다시 알린다',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'nudge-'));let tries=0;
 const w=createWatches({file:join(dir,'w.json'),checkRecipient:async()=>null,send:async()=>'box1',sendState:()=>'failed',
  wake:async()=>{if(++tries===1)throw Error('저장 실패');}});
 await w.add({key:'villager:sender01',kind:'ask',to:'villager:worker01',text:'할 일'});
 await w.tick();assert.equal((await w.all())[0].state,'watching');await w.tick();await w.tick();
 assert.equal(tries,2);assert.equal((await w.all())[0].state,'fired');
});

test('앞 알림을 저장하는 사이 결과나 받음이 온 부탁에는 늦음 알림을 보내지 않는다',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'nudge-'));const M=60000;let t=1e12,ids=[];const woke=[];
 const w=createWatches({file:join(dir,'w.json'),now:()=>t,send:async()=>'box1',sendState:()=>'sent',
  wake:async(key,text)=>{woke.push(text);if(woke.length===1){
   await w.reportSaved('villager:worker02',{at:t+1,result:'[부탁 '+ids[1].slice(0,8)+'] 끝'});await w.add({key:'villager:worker03',kind:'ack',id:ids[2]});}}});
 for(const n of [1,2,3])ids.push((await w.add({key:'villager:sender01',kind:'ask',to:'villager:worker0'+n,text:'할 일 '+n})).id);
 await w.tick();t+=11*M;await w.tick();t+=2*M;await w.tick();
 assert.equal(woke.filter(x=>/아직 없습니다/.test(x)).length,1);assert.equal(woke.length,2);
});

test('전달함 파일 저장이 한 번 실패해도 실패 안내가 남고 두 번 저장되지 않는다',async()=>{
 const {createOutbox}=await import('./outbox.mjs');const {mkdir,rm}=await import('node:fs/promises');
 const dir=await mkdtemp(join(tmpdir(),'nudge-'));const file=join(dir,'o.json');
 const make=()=>createOutbox({file,autoRetry:false,deliver:async()=>({status:'accepted'})});const box=make();await box.load();
 const w=createWatches({file:join(dir,'w.json'),send:async()=>'box1',sendState:()=>'failed',
  wake:async(key,text,villager,dedupKey)=>{await box.add({key,text,villager,dedupKey});}});
 await w.add({key:'villager:sender01',kind:'ask',to:'villager:worker01',text:'할 일'});
 await mkdir(file+'.tmp');await w.tick();assert.equal((await w.all())[0].state,'watching');assert.equal(box.list().length,0);
 await rm(file+'.tmp',{recursive:true});await w.tick();await w.tick();
 assert.equal((await w.all())[0].state,'fired');const again=make();await again.load();assert.equal(again.list().length,1);
});

test('쉬는지 조회하는 사이 착수하거나 남에게 맡겼으면 독촉하지 않는다',async()=>{
 for(const during of ['start','sub','none']){
  const dir=await mkdtemp(join(tmpdir(),'nudge-'));const M=60000,B='villager:worker01';let t=1e12,id;const woke=[];
  const w=createWatches({file:join(dir,'w.json'),now:()=>t,send:async()=>'box1',sendState:()=>'sent',wake:async(k,x)=>woke.push(x),
   loadWorker:async()=>{if(during==='start')await w.add({key:B,kind:'start',id});if(during==='sub')await w.add({key:B,kind:'ask',to:'villager:worker02',text:'나눠 맡김'});return {slots:1};}});
  id=(await w.add({key:'villager:sender01',kind:'ask',to:B,text:'할 일'})).id;await w.add({key:B,kind:'ack',id});
  t+=21*M;await w.tick();assert.equal(woke.length,during==='none'?1:0,during);
 }
});

test('대기열의 40분은 빼고 실제 전달 시각부터 10분·받고 쉰 20분만 센다',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'handoff-')),M=60000,woke=[];
 let t=1e12,delivery={state:'waiting'};
 const opts={file:join(dir,'w.json'),now:()=>t,loadWorker:async()=>({slots:1}),send:async()=> 'box1',
  sendState:()=>delivery,wake:async(k,x)=>woke.push(k)};
 const w=createWatches(opts),key='villager:sender01',to='orca:worker01';
 const {id}=await w.add({key,kind:'ask',to,text:'점검'});
 t+=40*M;await w.tick();assert.deepEqual(woke,[]);
 delivery={state:'sent',doneAt:t};
 const again=createWatches(opts);
 t+=10*M-1;await again.tick();assert.deepEqual(woke,[]);
 t++;await again.tick();await again.tick();assert.deepEqual(woke,[key]);
 await again.add({key:to,kind:'ack',id});
 t+=20*M-1;await again.tick();assert.deepEqual(woke,[key]);
 t++;await again.tick();await again.tick();assert.deepEqual(woke,[key,to]);
});

test('전달 확인 전 이른 접수가 있어도 대기 시간으로 독촉하지 않는다',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'handoff-')),M=60000,woke=[];
 let t=1e12,delivery={state:'waiting'};
 const w=createWatches({file:join(dir,'w.json'),now:()=>t,loadWorker:async()=>({slots:1}),send:async()=> 'box1',
  sendState:()=>delivery,wake:async k=>woke.push(k)});
 const to='villager:worker01';
 const {id}=await w.add({key:'villager:sender01',kind:'ask',to,text:'점검'});
 await w.add({key:to,kind:'ack',id});
 t+=40*M;await w.tick();assert.deepEqual(woke,[]);
 delivery={state:'sent',doneAt:t};
 t+=20*M-1;await w.tick();assert.deepEqual(woke,[]);
 t++;await w.tick();assert.deepEqual(woke,[to]);
});

test('받음 전용만 묶음 표시하고, 종결·취소·만료된 원래 부탁만 전달 대상에서 뺀다',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'needed-')),sent=[];
 let t=1e12;
 const opts={file:join(dir,'w.json'),now:()=>t,send:async(k,x,d,a)=>'box'+sent.push(a),wake:async()=>{}};
 const w=createWatches(opts),to='orca:worker01',base={key:'villager:sender01',kind:'ask',to,hours:1};
 const a=await w.add({...base,text:'공지. 받음만 남기면 돼요.'});
 const b=await w.add({...base,text:'받음만으로 끝내지 말고 결과 주세요'});
 await w.add({...base,text:'점검'});
 await w.add({...base,text:'점검 추가'});
 assert.deepEqual(sent.map(x=>!!x.ackOnly),[true,false,false,false]);
 assert.equal(w.needed('box1'),true);
 await w.add({key:to,kind:'ack',id:a.id});
 await w.add({key:to,kind:'ack',id:b.id});
 assert.equal(w.needed('box1'),false);assert.equal(w.needed('box2'),true);
 await w.reportSaved(to,{at:++t,result:'완료',re:b.id});
 const again=createWatches(opts),rows=await again.all();
 rows[2].state='cancelled';
 assert.deepEqual(['box1','box2','box3','box4','unrelated'].map(x=>again.needed(x)),[false,false,false,true,true]);
 t+=3600000;assert.equal(again.needed('box4'),false);
});

test('재시작 후 첫 지켜보기 전에도 기존 회신에 맞는 부탁만 제외한다',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'needed-'));
 let latest=null;
 const opts={file:join(dir,'w.json'),now:()=>1000,send:async()=> 'box1',reportOf:()=>latest};
 const w=createWatches(opts);
 const {id}=await w.add({key:'villager:sender01',kind:'ask',to:'orca:worker01',text:'시험'});
 const again=createWatches(opts);await again.all();
 latest={at:1010,result:'다른 일',hist:[{at:900,re:id,result:'옛 회신'}]};
 assert.equal(again.needed('box1'),true);
 latest.hist.push({at:1005,re:id,result:'해당 회신'});
 assert.equal(again.needed('box1'),false);
 assert.equal(again.needed('result-box'),true);
});
