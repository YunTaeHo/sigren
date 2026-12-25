import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createSigrenApp} from './sigren.mjs';

const here=dirname(fileURLToPath(import.meta.url));
const execFileAsync=promisify(execFile);

async function mkSandbox(t){
 const dir=await mkdtemp(join(tmpdir(),'sigren-unified-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 return {
  runtimeDir:join(dir,'runtime'),
 };
}

test('끄면 연결이 끊기고 다시 켜면 재시작 횟수가 하나 는다',async t=>{
 const sb=await mkSandbox(t);
 const commonOpts={
  port:0,
  runtimeDir:sb.runtimeDir,
  autoStartTimers:false,
  startSource:'launchd',
 };
 const app1=await createSigrenApp(commonOpts);
 const {port:p1}=await app1.listen();
 const h1=await fetch(`http://127.0.0.1:${p1}/api/health`).then(r=>r.json());
 assert.equal(h1.ok,true);
 assert.equal(h1.startSource,'launchd');
 assert.equal(h1.restarts24h,0);

 await app1.close();
 await assert.rejects(()=>fetch(`http://127.0.0.1:${p1}/api/health`));

 const app2=await createSigrenApp(commonOpts);
 t.after(()=>app2.close());
 const {port:p2}=await app2.listen();
 const h2=await fetch(`http://127.0.0.1:${p2}/api/health`).then(r=>r.json());
 assert.equal(h2.ok,true);
 assert.equal(h2.restarts24h,1);
});

test('git 기준선·제외 규칙 검증',async()=>{
 const {stdout:rev}=await execFileAsync('git',['-C',here,'rev-parse','--is-inside-work-tree']);
 assert.equal(rev.trim(),'true');
 const {stdout:log}=await execFileAsync('git',['-C',here,'log','--oneline','-n','1']);
 assert.ok(log.trim().length>0);
 for(const ignored of ['.sigren-runtime/onboarding.json','.sigren-runtime/outbox.json','.sigren-runtime/owner.json','.env','debug.log']){
  const {stdout}=await execFileAsync('git',['-C',here,'check-ignore',ignored]);
  assert.equal(stdout.trim(),ignored);
 }
});
