import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createSigrenApp} from './sigren.mjs';

test('주소 분리 전 응답과 권한 거부 유지',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'sigren-routes-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const app=await createSigrenApp({
  port:0,autoStartTimers:false,runtimeDir:dir,targets:{},run:async()=>{throw Error('no tools');},
 });
 t.after(()=>app.close());
 const {port}=await app.listen();
 const base='http://127.0.0.1:'+port;
 async function check(path,status,body,headers={},method='GET'){
  const r=await fetch(base+path,{headers,method});
  assert.equal(r.status,status,path);
  assert.equal(r.headers.get('cache-control'),'no-store',path);
  if(body===null)assert.equal(await r.text(),'',path);
  else assert.deepEqual(await r.json(),body,path);
 }
 const read=name=>({'sec-fetch-site':'same-origin','x-sigren-read':name});
 await check('/api/camera-events',200,{items:[]},read('camera-events'));
 await check('/api/villager-conversation',403,{error:'origin'});
 await check('/api/no-such-route',404,null);
 for(const name of ['recent','schedule'])
  await check('/api/session/'+name,400,{error:'invalid'},read('session-'+name));
 for(const name of ['session/recent','report-marks','agent/context','session/work','session/schedule'])
  await check('/api/'+name,403,{error:'forbidden'});
 for(const name of ['agent/report','agent/watch','report-marks'])
  await check('/api/'+name,403,{error:'forbidden'},{},'POST');
 for(const name of ['meetings','promises','tasks','decisions','digest','docs','quests','staff-directory','agent/hire','session/upload','admin/restart'])
  await check('/api/'+name,404,null);
});
