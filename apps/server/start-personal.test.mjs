import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {missingPart,personalEnvironment,readOptions,runningAddress} from './start-personal.mjs';

test('아무것도 안 적으면 정한 자료 폴더와 주소를 쓴다',()=>{
  assert.deepEqual(readOptions([],'/home/minji'),{data:'/home/minji/Library/Application Support/SigrenPersonal',port:48470,opens:true,help:false});
  const changed=readOptions(['--data','/tmp/a','--port','48592','--no-open']);
  assert.deepEqual([changed.data,changed.port,changed.opens],['/tmp/a',48592,false]);
  for(const port of ['80','abc','70000'])assert.throws(()=>readOptions(['--port',port]),/--port/);
});

test('자료는 고른 폴더 안에 두고 맥 알림은 끈다',()=>{
  const env=personalEnvironment({data:'/tmp/a',port:48592},{PATH:'/bin'});
  assert.ok(env.SIGREN_RUNTIME_DIR.startsWith('/tmp/a/'));
  assert.deepEqual([env.SIGREN_PORT,env.SIGREN_NOTIFY,env.PATH],['48592','0','/bin']);
});

test('모자란 것이 있으면 무엇을 할지 알려 준다',()=>{
  assert.match(missingPart({version:'20.1.0',hasScreen:true}),/Node\.js 22\.13/);
  assert.match(missingPart({version:'22.13.0',hasScreen:false}),/npm ci/);
  assert.equal(missingPart({version:'24.0.0',hasScreen:true}),'');
});

test('같은 자료로 이미 켜져 있으면 그 주소를 돌려준다',async()=>{
  const data=mkdtempSync(join(tmpdir(),'sigren-start-'));
  try{
    assert.equal(await runningAddress(data),'');
    mkdirSync(join(data,'runtime'));
    writeFileSync(join(data,'runtime/server.port'),'48592');
    assert.equal(await runningAddress(data,async()=>({json:async()=>({ok:true})})),'http://127.0.0.1:48592/office/');
    assert.equal(await runningAddress(data,async()=>{throw new Error('꺼짐');}),'');
  }finally{rmSync(data,{recursive:true,force:true});}
});
