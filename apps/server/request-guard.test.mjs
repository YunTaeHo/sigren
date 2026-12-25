import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import test from 'node:test';
import {guardRequest} from './request-guard.mjs';

async function serve(context,handler,log=()=>{}){
  const server=createServer(guardRequest(handler,{log}));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  context.after(()=>server.close());
  return `http://127.0.0.1:${server.address().port}`;
}

test('요청 하나가 실패해도 서버는 꺼지지 않고 다음 요청에 답한다',async context=>{
  const logged=[];
  const address=await serve(context,async(req,res)=>{
    if(req.url.startsWith('/broken'))throw Error('고장');
    res.end('ok');
  },line=>logged.push(line));
  const broken=await fetch(address+'/broken?token=sample');
  assert.equal(broken.status,500);
  assert.deepEqual(await broken.json(),{error:'server_error'});
  assert.equal(await (await fetch(address+'/next')).text(),'ok');
  assert.match(logged[0],/GET \/broken Error: 고장/);
  assert.doesNotMatch(logged[0],/sample/);
});

test('답을 보내다 실패하면 연결만 끊고 서버는 남는다',async context=>{
  const address=await serve(context,async(req,res)=>{
    if(req.url!=='/half')return res.end('ok');
    res.write('절반');
    throw Error('도중 고장');
  });
  await assert.rejects(fetch(address+'/half').then(response=>response.text()));
  assert.equal(await (await fetch(address+'/next')).text(),'ok');
});
