import test from 'node:test';import assert from 'node:assert/strict';
import {elapsed,workHead,splitHeld} from './src/talk-work.js';
test('지금 단계와 진행 수',()=>{
  assert.deepEqual(workHead({steps:[{title:'읽기',state:'done'},{title:'고치기',state:'running'}],plan:[{title:'가',state:'done'},{title:'나',state:'running'}]}),{title:'고치기',count:'1/2'});
  assert.equal(workHead({steps:[{title:'읽기',state:'done'}],plan:[{title:'나',state:'running'}]}).title,'나');
  assert.deepEqual(workHead({}),{title:'다음 단계 생각하는 중',count:''});
  assert.deepEqual([elapsed(59000),elapsed(61000),elapsed(3700000)],['59초','1분 1초','1시간 1분']);
});
test('대기 중인 말은 대화와 분리, 방금 맡긴 말은 중복 없이',()=>{
  const row={id:'a',mode:'hold',state:'waiting',source:'human'};
  const w=splitHeld([row,{id:'b',mode:'hold',state:'sent',source:'human'},{id:'c',state:'waiting',source:'work'}],
    [{id:'a',held:true,at:1000},{id:'d',held:true,at:1000},{id:'e',at:1000}],2000);
  assert.deepEqual(w.held.map(x=>x.id),['a','d']);assert.deepEqual(w.orders.map(x=>x.id),['b','c']);assert.deepEqual(w.local.map(x=>x.id),['e']);
  assert.deepEqual(splitHeld([],[{id:'d',held:true,at:1000}],20000).held,[]);
});
test('지금·일반·순서 대기를 서버 순서로 표시하고 다른 줄이 차지한 번호를 유지한다',()=>{
  const waiting={state:'waiting',source:'human'};
  const orders=[{...waiting,id:'a',mode:'hold',queuePosition:5,longWait:true},
    {...waiting,id:'b',queuePosition:3,queueReason:'앞선 말 대기'},
    {...waiting,id:'c',mode:'now',queuePosition:1},
    {...waiting,id:'d',source:'work',queuePosition:2},
    {...waiting,id:'e',state:'checking'}];
  const w=splitHeld(orders,[{id:'b',held:false},{id:'c',held:false}]);
  assert.deepEqual(w.held.map(x=>x.id),['c','b','a']);
  assert.equal(w.held[1].queueReason,'앞선 말 대기');
  assert.equal(w.held[1].queuePosition,3);
  assert.equal(w.held[2].longWait,true);
  assert.deepEqual(w.orders.map(x=>x.id),['d','e']);
  assert.deepEqual(w.local,[]);
  assert.equal(orders[0].id,'a');
});
test('번호 없는 일반 대기는 원래 순서를 유지하고 응답 전 임시 대화와 겹치지 않는다',()=>{
  const row={state:'waiting',source:'human',at:2000,text:'메시지'};
  const w=splitHeld([{...row,id:'a'},{...row,id:'b'}],[{text:'메시지',at:1900},{text:'다른 말',at:1900}]);
  assert.deepEqual(w.held.map(x=>x.id),['a','b']);
  assert.deepEqual(w.local,[{text:'다른 말',at:1900}]);
});
