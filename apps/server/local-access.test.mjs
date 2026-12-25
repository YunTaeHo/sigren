import test from 'node:test';
import assert from 'node:assert/strict';
import {request} from 'node:http';
import {mkdtemp,readFile,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createSigrenApp} from './sigren.mjs';
import {evaluateAccess,officeAccess} from './sigren-access.mjs';

const local={host:'127.0.0.1:48470',origin:'http://127.0.0.1:48470','sec-fetch-site':'same-origin'};
const gate=(change={},settings={boundPort:48470})=>evaluateAccess({method:'POST',url:'/api/live',headers:{...local,...change}},settings);
const forwardedHeaders=[
  {'x-forwarded-for':'100.64.0.1'},{'x-forwarded-host':'mac.example.ts.net'},{'x-forwarded-proto':'https'},
  {forwarded:'for=other'},{'tailscale-user-login':'owner@example.test'},{'tailscale-funnel-request':'?1'},
];
const wrongHosts=[undefined,'','localhost:48470','127.0.0.1','127.0.0.1:48471','127.0.0.1.example.test:48470','mac.example.ts.net','0.0.0.0:48470'];
const wrongOrigins=['null','https://127.0.0.1:48470','http://localhost:48470','http://127.0.0.1:48471','https://evil.example'];

test('이 맥의 127.0.0.1 주소로 직접 온 요청만 통과한다',()=>{
  assert.deepEqual(gate(),{ok:true,mode:'local',expectedOrigin:'http://127.0.0.1:48470'});
  assert.ok(officeAccess(gate()));
  assert.equal(officeAccess({ok:true,mode:'tailnet'}),false);
  for(const host of wrongHosts)assert.equal(gate({host}).ok,false,String(host));
  for(const url of ['/office/','/office/models/knight.glb','/api/live','/office/../x']){
    assert.equal(evaluateAccess({method:'GET',url,headers:{host:'outside.test'}},{boundPort:48470}).ok,false,url);
  }
});

test('전달 머리글이 하나라도 붙은 요청은 거절한다',()=>{
  for(const headers of forwardedHeaders)assert.equal(gate(headers).reason,'local_proxy_denied',Object.keys(headers)[0]);
});

test('다른 출처와 다른 사이트에서 온 요청은 거절한다',()=>{
  for(const origin of wrongOrigins)assert.equal(gate({origin}).reason,'local_origin_mismatch',origin);
  assert.equal(gate({'sec-fetch-site':'cross-site'}).reason,'cross_site');
});

test('옛 원격 설정을 넣어도 원격 주소는 열리지 않는다',()=>{
  const settings={boundPort:48470,remoteEnabled:true,remoteHost:'mac.example.ts.net',remoteLogins:['owner@example.test']};
  const remote={
    host:'mac.example.ts.net',origin:'https://mac.example.ts.net','x-forwarded-host':'mac.example.ts.net',
    'x-forwarded-proto':'https','x-forwarded-for':'100.64.0.1','tailscale-user-login':'owner@example.test',
    'tailscale-headers-info':'https://tailscale.com/s/serve-headers',
  };
  assert.equal(gate(remote,settings).ok,false);
});

test('켜 둔 서버도 전달된 요청, 다른 Host, 다른 출처, 동작 표시가 없는 쓰기를 거절한다',async context=>{
  const runtimeDir=await mkdtemp(join(tmpdir(),'sigren-local-access-'));
  context.after(()=>rm(runtimeDir,{recursive:true,force:true}));
  const app=await createSigrenApp({
    port:0,runtimeDir,autoStartTimers:false,
    env:{SIGREN_PRIVATE_OFFICE:'1',SIGREN_REMOTE_HOST:'mac.example.ts.net',SIGREN_REMOTE_LOGINS:'owner@example.test'},
    run:async()=>{throw Error('no external tools');},
  });
  context.after(()=>app.close());
  const {port}=await app.listen();
  assert.equal(app.servers.primary.address().address,'127.0.0.1');
  const own={host:`127.0.0.1:${port}`,origin:`http://127.0.0.1:${port}`,'sec-fetch-site':'same-origin','content-type':'application/json'};
  const call=(path,headers,method='POST')=>new Promise((resolve,reject)=>{
    const outgoing=request({host:'127.0.0.1',port,path,method,headers},response=>{
      response.resume();
      resolve(response.statusCode);
    });
    outgoing.on('error',reject);
    outgoing.end(method==='POST'?'{}':undefined);
  });
  const writes=[
    ['/api/session/order','session-order'],['/api/personal/delegate','personal'],['/api/personal/connect-member','personal'],
    ['/api/report-marks','report-marks'],['/api/onboarding/mark','onboarding'],
  ];
  for(const [path,action] of writes){
    const headers={...own,'x-sigren-action':action};
    assert.notEqual(await call(path,headers),403,path);
    assert.equal(await call(path,{...headers,'x-sigren-action':'ignored'}),403,path);
    assert.equal(await call(path,{...headers,origin:'https://evil.example'}),403,path);
    assert.equal(await call(path,{...headers,'sec-fetch-site':'cross-site'}),403,path);
    assert.equal(await call(path,{...headers,host:'mac.example.ts.net',origin:'https://mac.example.ts.net'}),403,path);
    for(const extra of forwardedHeaders)assert.equal(await call(path,{...headers,...extra}),403,path);
  }
  for(const path of ['/','/office/','/api/live','/api/health','/api/owner','/api/my-turn']){
    assert.equal(await call(path,{host:'mac.example.ts.net','tailscale-user-login':'owner@example.test'},'GET'),403,path);
  }
});

test('서버 코드는 원격 접속 설정을 읽지 않는다',async()=>{
  const folder=new URL('.',import.meta.url);
  for(const name of (await readdir(folder)).filter(name=>name.endsWith('.mjs')&&!name.includes('.test.'))){
    const source=await readFile(new URL(name,folder),'utf8');
    assert.doesNotMatch(source,/SIGREN_REMOTE|SIGREN_PRIVATE_OFFICE|tailnet/,name);
  }
});
