import test from 'node:test';
import assert from 'node:assert/strict';
import {watchDpr} from '../office/src/dpr-watch.js';
function fakeWin(dpr){const w={devicePixelRatio:dpr,live:[],resize:new Set(),made:[],
  matchMedia(q){const m={q,ls:new Set(),addEventListener(_,f){this.ls.add(f);},removeEventListener(_,f){this.ls.delete(f);}};w.made.push(m);w.live.push(m);return m;},
  addEventListener(t,f){if(t==='resize')w.resize.add(f);},removeEventListener(t,f){if(t==='resize')w.resize.delete(f);},
  setDpr(n){const old=w.devicePixelRatio;w.devicePixelRatio=n;for(const m of w.live.slice()){const was=m.q.includes(`${old}dppx`);if(was)for(const f of [...m.ls])f();}}};return w;}
test('창 크기 고정, 배율만 2→1→1.5→2→1: 매번 알림, 매번 새 배율 조건으로 연결',()=>{
  const w=fakeWin(2);const seen=[];const off=watchDpr(w,()=>seen.push(w.devicePixelRatio));
  for(const d of [1,1.5,2,1])w.setDpr(d);
  assert.deepEqual(seen,[1,1.5,2,1]);
  assert.deepEqual(w.made.map(m=>m.q),['(resolution: 2dppx)','(resolution: 1dppx)','(resolution: 1.5dppx)','(resolution: 2dppx)','(resolution: 1dppx)']);
  assert.equal(w.made.slice(0,-1).every(m=>m.ls.size===0),true,'이전 조건은 정리됨');assert.equal(w.made.at(-1).ls.size,1);
  off();assert.equal(w.made.at(-1).ls.size,0);assert.equal(w.resize.size,0);w.setDpr(2);assert.equal(seen.length,4);
});
test('창 크기 변경도 그대로 알림',()=>{const w=fakeWin(1);let n=0;watchDpr(w,()=>n++);for(const f of w.resize)f();assert.equal(n,1);});
