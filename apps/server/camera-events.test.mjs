import test from 'node:test';
import assert from 'node:assert/strict';
import {cameraEvents} from './camera-events.mjs';
test('허용 항목만 받고 반복 묶음과 최근 100개만 보관한다',()=>{
  let t=0;
  const log=cameraEvents(()=>t);
  const row={kind:'jump',mode:'talk',ms:17,move:31,zoom:2,turn:4};
  for(const bad of [{extra:'x'},{mode:'unknown'},{kind:'unknown'},{turn:-1},{move:Infinity},{zoom:'0'}])
    assert.equal(log.add({...row,...bad}),false);
  log.add(row);log.add({...row,move:50});
  assert.deepEqual(log.list(),[{...row,move:50,at:0,count:2}]);
  for(let i=0;i<110;i++){t+=30001;log.add(row);}
  assert.equal(log.list().length,100);
});

test('카메라 기록은 같은 출처에서만 쓰고 전용 머리말로만 읽는다',async t=>{
  const {mkdtemp,rm}=await import('node:fs/promises');
  const {tmpdir}=await import('node:os');
  const {join}=await import('node:path');
  const {createSigrenApp}=await import('./sigren.mjs');
  const dir=await mkdtemp(join(tmpdir(),'camera-test-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const app=await createSigrenApp({
    port:0,autoStartTimers:false,
    runtimeDir:join(dir,'runtime'),
    handoffDir:join(dir,'handoffs'),
    collabLive:async()=>({tasks:[]}),decisionOptions:{listVillager:async()=>[],listOrca:async()=>[],log:()=>{}},
  });
  t.after(()=>app.close());
  const {port}=await app.listen();
  const origin='http://127.0.0.1:'+port,url=origin+'/api/camera-events';
  const headers={origin,'sec-fetch-site':'same-origin','x-sigren-action':'camera-events','content-type':'application/json'};
  const body=JSON.stringify({kind:'slow',mode:'return',ms:250,turn:1,move:2,zoom:3});
  const post=(more={},data=body)=>fetch(url,{method:'POST',headers:{...headers,...more},body:data});
  assert.equal((await post({origin:'https://example.invalid'})).status,403);
  assert.equal((await post({'x-sigren-action':''})).status,403);
  assert.equal((await post({},'{}')).status,400);
  assert.equal((await post()).status,200);
  assert.equal((await fetch(url)).status,403);
  const {items}=await (await fetch(url,{headers:{'x-sigren-read':'camera-events'}})).json();
  assert.equal(items.length,1);
  assert.equal(items[0].count,1);
});
