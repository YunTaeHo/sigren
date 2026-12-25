import test from 'node:test';
import assert from 'node:assert/strict';
import {watchRecent,trackActivity} from './src/talk-refresh.js';

const ok=messages=>({ok:true,json:async()=>({messages})});
const part={id:1,role:'assistant',partial:true,text:'진행'};
const final={...part,partial:false,text:'완료'};
function setup(t,reply){
  t.mock.timers.enable({apis:['Date','setTimeout'],now:1000});
  const calls=[],rows=[],errors=[],activity={working:false,sent:0,until:0};
  globalThis.document={hidden:false};
  t.mock.method(globalThis,'fetch',async(url,{signal})=>{
    calls.push({url,signal});return reply(calls.length,signal);
  });
  const start=()=>watchRecent('orca:a+b',activity,d=>rows.push(d.messages),()=>errors.push(Date.now()));
  const poll=start();
  t.after(()=>{poll.stop();delete globalThis.document;});
  const tick=async(ms=0)=>{t.mock.timers.tick(ms);await new Promise(resolve=>setImmediate(resolve));};
  return {tick,calls,rows,errors,activity,poll,start};
}
test('작업 종료 뒤 결정 대기 상태에서도 늦은 최종 답까지 최신 조회',async t=>{
  const {tick,calls,rows,activity,poll}=setup(t,n=>ok(n<6?[]:[final]));
  await tick();trackActivity(activity,true,0);trackActivity(activity,false,0);poll.refresh();await tick();
  for(let i=0;i<4;i++)await tick(1000);
  assert.deepEqual(rows.at(-1),[final]);assert.equal(calls.length,6);
  assert.ok(calls.every(c=>c.url==='/api/session/recent?key=orca%3Aa%2Bb&live=1'));
  await tick(12000);const n=calls.length;await tick(4999);assert.equal(calls.length,n);await tick(1);assert.equal(calls.length,n+1);
});
test('전송 후 30초 추적, 종료 신호가 추적을 단축하지 않는다',()=>{
  const a={working:true,sent:0,until:0};const now=Date.now();trackActivity(a,false,1);
  assert.ok(a.until>=now+30000);assert.equal(a.sent,1);
});
test('상태가 늦어도 미완 답은 빠르게, 오래 멈춘 답은 느리게 계속 갱신',async t=>{
  const {tick,calls}=setup(t,n=>ok([{...part,text:n<4?'가':'나'}]));
  await tick();for(let i=0;i<4;i++)await tick(1000);assert.equal(calls.length,5);
  await tick(30000);await tick(4999);assert.equal(calls.length,6);await tick(1);assert.equal(calls.length,7);
});
test('느린 요청에 반복 신호가 와도 하나만 실행, 시간 초과 뒤 자동 복구',async t=>{
  const {tick,calls,poll,rows,errors}=setup(t,(n,s)=>n===1?new Promise((_,reject)=>s.addEventListener('abort',()=>reject(s.reason))):ok([final]));
  poll.refresh();poll.refresh();await tick(5999);assert.equal(calls.length,1);await tick(1);
  assert.equal(errors.length,1);assert.ok(calls[0].signal.aborted);await tick(250);assert.deepEqual(rows,[[final]]);
});
test('연속 통신·응답 오류는 간격을 늘리고 성공 후 원래 주기로 복귀',async t=>{
  const {tick,calls,rows,errors}=setup(t,n=>{if(n===1)throw Error();return n===2?{ok:false}:n<6?ok(null):ok([final]);});
  await tick();for(const ms of [1000,2000,4000,8000,10000,5000]){const n=calls.length;await tick(ms-1);assert.equal(calls.length,n);await tick(1);assert.equal(calls.length,n+1);}
  assert.equal(errors.length,5);assert.equal(rows.length,2);
});
test('숨김·닫힘 뒤 늦은 응답 무시, 재개 시 즉시 최신 조회',async t=>{
  let finish;const {tick,calls,poll,start,rows,errors}=setup(t,n=>n===1?new Promise(r=>finish=r):ok([final]));
  document.hidden=true;poll.stop();assert.ok(calls[0].signal.aborted);finish(ok([part]));await tick(60000);
  assert.equal(calls.length,1);assert.deepEqual(rows,[]);assert.deepEqual(errors,[]);
  document.hidden=false;const next=start();await tick();assert.deepEqual(rows,[[final]]);next.stop();await tick(60000);assert.equal(calls.length,2);
});
