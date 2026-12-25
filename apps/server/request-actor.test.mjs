import test from 'node:test';
import assert from 'node:assert/strict';
import {request} from 'node:http';
import {randomUUID} from 'node:crypto';
import {copyFile,mkdir,mkdtemp,readdir,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {authenticateRequest} from './request-actor.mjs';

const host='office.mock.ts.net';
const settings={boundPort:48370};
const forwarded={'x-forwarded-host':host,'x-forwarded-proto':'https','x-forwarded-for':'100.64.1.2',
 'tailscale-headers-info':'https://tailscale.com/s/serve-headers','tailscale-user-login':'owner@example.test'};
const local={host:'127.0.0.1:48370'},secret=randomUUID(),token={'x-sigren-agent-token':secret};
test('이 맥의 직접 요청과 인증값으로만 역할 결정, 전달된 요청·위조·중복·다른 출처는 거부',()=>{
 const role=(headers,ip='127.0.0.1')=>authenticateRequest({url:'/api/live',headers,socket:{remoteAddress:ip},
  body:{role:'owner'},actor:{role:'owner'}},settings,secret).actor;
 assert.deepEqual(role(local),{role:'owner',id:'owner'});
 assert.deepEqual(role({...local,...token,'x-sigren-agent':'owner'}),{role:'agent',id:'agent'});
 for(const h of [{...forwarded,host,origin:'https://'+host},{...forwarded,...local},{...forwarded,...local,...token},
  {host,'x-sigren-role':'owner'},{...local,'sec-fetch-site':'cross-site'},{...local,...token,origin:'http://127.0.0.1:48370'},
  {...local,'x-forwarded-host':host},...['',secret+','+secret,'가'.repeat(secret.length),[secret]].map(v=>({...local,'x-sigren-agent-token':v}))])
  assert.equal(role(h).role,'guest');
 assert.equal(role(local,'192.0.2.1').role,'guest');
});

// 실행 자료와 인증값은 임시 폴더에만 둔다. 서버 코드와 공용 규칙만 복사한다.
async function sandbox(t){
 const dir=await mkdtemp(join(tmpdir(),'sigren-actor-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 for(const sub of ['apps/server','shared','shared/game-rules','shared/protocol']){
  const dest=join(dir,sub),source=new URL('../../'+sub+'/',import.meta.url);
  await mkdir(dest,{recursive:true});
  for(const f of await readdir(source)){
   if(!f.includes('.test.')&&/\.(mjs|js)$/.test(f))await copyFile(new URL(f,source),join(dest,f));
  }
 }
 const root=join(dir,'apps/server'),runtime=join(root,'.sigren-runtime');
 await mkdir(runtime);
 await writeFile(join(runtime,'agent-token'),secret,{mode:0o600});
 const {createSigrenApp}=await import(join(root,'sigren.mjs'));
 const app=await createSigrenApp({port:0,autoStartTimers:false,targets:{},env:{},run:async()=>{throw Error('no external tools');}});
 t.after(()=>app.close());
 const {port}=await app.listen();
 return (path,headers={},method='GET',body={})=>new Promise((resolve,reject)=>{
  const r=request({host:'127.0.0.1',port,path,method,headers,timeout:3000},res=>{
   res.resume();resolve(res.statusCode);
  });
  r.on('error',reject).on('timeout',()=>r.destroy(Error('timeout')));
  r.end(method==='POST'?(body===null?'{':JSON.stringify(body)):undefined);
 });
}

async function paths(){
 const all=new Set(['/','/office/','/office/index.html','/unknown']);
 for(const f of await readdir(new URL('.',import.meta.url))){
  if(!/^routes-.*\.mjs$/.test(f)||f.endsWith('.test.mjs'))continue;
  const source=await readFile(new URL(f,import.meta.url),'utf8');
  for(const [,p] of source.matchAll(/['"](\/[a-zA-Z0-9._/-]+)['"]/g))all.add(p);
 }
 return all;
}
test('전달된 요청은 실시간 포함 모든 주소에서 거부, 맥과 에이전트는 기존 검사 유지',async t=>{
 const call=await sandbox(t),urls=await paths();
 assert.ok(urls.has('/api/live')&&urls.has('/api/agent/report')&&urls.size>25);
 const guest={...forwarded,'sec-fetch-site':'same-origin',
  'x-sigren-role':'owner','x-sigren-read':'events','x-sigren-action':'personal'};
 for(const url of urls)for(const method of ['GET','POST'])
  assert.equal(await call(url,guest,method,{role:'owner',by:'owner',actor:{role:'owner'}}),403,method+' '+url);
 t.diagnostic('손님 거부 확인 주소 '+urls.size+'개, 조회와 쓰기 각각 확인');
 const read={'x-sigren-read':'report-marks','sec-fetch-site':'same-origin'};
 assert.equal(await call('/api/report-marks',read),200);
 // 정상 인증에서는 본문 검사까지 도달한다. 깨진 시험 본문으로 부작용을 막는다.
 for(const url of urls){
  if(!url.startsWith('/api/agent/')||url.endsWith('/context'))continue;
  assert.equal(await call(url,{},'POST',null),403,url);
  assert.equal(await call(url,token,'POST',null),400,url);
 }
 assert.equal(await call('/api/agent/context?delivery=missing',token),404);
 assert.equal(await call('/api/report-marks',{...token,...read}),200);
});
