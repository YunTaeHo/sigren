import test from 'node:test';
import assert from 'node:assert/strict';
import {makeFetch,reqIdFor,hashKey,netState,_setNetForTest} from '../office/src/net.js';

const fakeBase=(opts={})=>{const calls=[];const f=async(url,init={})=>{calls.push({url,init});
  if(opts.hang)return new Promise((_,rej)=>init.signal?.addEventListener('abort',()=>{const e=new Error('aborted');e.name='AbortError';rej(e);}));
  if(opts.fail)throw new TypeError('Failed to fetch');
  await new Promise(r=>setTimeout(r,opts.delay||5));
  return new Response(JSON.stringify(opts.body||{ok:true}),{status:opts.status||200,headers:{'content-type':'application/json'}});};f.calls=calls;return f;};
const post=(body,action='promise')=>({method:'POST',headers:{'content-type':'application/json','x-sigren-action':action},body:JSON.stringify(body)});
test.beforeEach(()=>_setNetForTest({online:true,live:'live',last:null,sending:0}));

test('두 번 눌러도 가는 중인 같은 쓰기는 한 번만 보낸다',async()=>{
  const base=fakeBase({delay:30});const f=makeFetch(base);
  const [a,b]=await Promise.all([f('/api/session/order',post({what:'x'})),f('/api/session/order',post({what:'x'}))]);
  assert.equal(base.calls.length,1);assert.equal((await a.json()).ok,true);assert.equal((await b.json()).ok,true);
});
test('쓰기에는 번호표: 실패 후 다시 보내면 같은 번호, 성공 뒤 같은 말은 새 번호',async()=>{
  let ok=false;const calls=[];
  const base=async(url,init)=>{calls.push(init.headers.get('x-sigren-req-id'));if(!ok)throw new TypeError('Failed to fetch');return new Response('{"ok":true}',{status:200});};
  const f=makeFetch(base);
  await f('/api/session/order',post({what:'y'}));ok=true;await f('/api/session/order',post({what:'y'}));await f('/api/session/order',post({what:'y'}));
  assert.ok(calls[0]);assert.equal(calls[0],calls[1]);assert.notEqual(calls[1],calls[2]);
  const k=hashKey('POST /api/a {}');const id=reqIdFor(k,0);assert.equal(reqIdFor(k,60e3),id);assert.notEqual(reqIdFor(k,200e3),id);
});
test('읽기(GET)와 /api 밖 요청은 손대지 않는다',async()=>{
  const base=fakeBase();const f=makeFetch(base);
  await f('/api/promises',{headers:{'x-sigren-read':'promises'}});await f('/office/icon.svg',{method:'POST'});
  assert.equal(base.calls.length,2);assert.equal(base.calls[0].init.headers['x-sigren-read'],'promises');assert.equal(base.calls[1].init.headers,undefined);
});
test('인터넷이 끊기면 보내지 않고 「연결 끊김」',async()=>{
  const base=fakeBase();const f=makeFetch(base);_setNetForTest({online:false});
  const r=await f('/api/session/order',post({what:'off'}));
  assert.equal(base.calls.length,0);assert.equal(r.status,503);assert.equal((await r.json()).error,'offline');assert.equal(netState().last.kind,'fail');
});
test('보내다 끊기면 실패 안내, 응답이 없으면 「갔을 수도 있음」',async()=>{
  let r=await makeFetch(fakeBase({fail:true}))('/api/session/order',post({what:'n'}));
  assert.equal(r.status,503);assert.equal((await r.json()).error,'network');
  r=await makeFetch(fakeBase({hang:true}),{timeout:30})('/api/session/order',post({what:'t'}));
  const j=await r.json();assert.equal(r.status,504);assert.equal(j.maybeSent,true);assert.match(netState().last.text,/갔을 수도/);
  assert.equal(netState().sending,0);
});
test('화면이 요청을 미리 막지 않고 서버로 보낸다',async()=>{
  const base=fakeBase();await makeFetch(base)('/api/report-marks',post({ids:['x'],read:true},'report-marks'));assert.equal(base.calls.length,1);
});
test('대화 지시에는 본문 clientReqId(재시도 시 같은 값), 이미 있으면 그대로',async()=>{
  let fail=true;const bodies=[];
  const base=async(url,init)=>{bodies.push(JSON.parse(init.body));if(fail)throw new TypeError('Failed to fetch');return new Response('{"ok":true}',{status:200});};
  const f=makeFetch(base);
  await f('/api/session/order',post({provider:'villager',id:'s1',text:'계속해'},'session-order'));fail=false;
  await f('/api/session/order',post({provider:'villager',id:'s1',text:'계속해'},'session-order'));
  assert.ok(bodies[0].clientReqId);assert.equal(bodies[0].clientReqId,bodies[1].clientReqId);assert.equal(bodies[1].text,'계속해');
  await f('/api/session/order',post({provider:'villager',id:'s1',text:'a',clientReqId:'mine-1'},'session-order'));assert.equal(bodies[2].clientReqId,'mine-1');
  await f('/api/report-marks',post({ids:['x'],read:true},'report-marks'));assert.equal(bodies[3].clientReqId,undefined);
});
test('맥이 응답하지 않으면(502) 안내하고, 다시 보낼 때 같은 번호표',async()=>{
  const base=fakeBase({status:502,body:{}});const f=makeFetch(base);
  await f('/api/session/order',post({what:'g'}));assert.match(netState().last.text,/맥이 응답하지/);
  await f('/api/session/order',post({what:'g'}));
  assert.equal(base.calls[0].init.headers.get('x-sigren-req-id'),base.calls[1].init.headers.get('x-sigren-req-id'));
});
test('서버가 403으로 거절해도 끊김 안내를 띄우지 않는다',async()=>{
  const base=fakeBase({status:403,body:{error:'forbidden'}});
  await makeFetch(base)('/api/decisions/1/answer',post({},'decisions'));
  assert.equal(netState().last,null);
});
