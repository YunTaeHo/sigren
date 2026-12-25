import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createConversationSender} from './villager-conversation-send.mjs';
import {createOutbox} from './outbox.mjs';

test('쉬던 대화에 첫 글 저장 직후 지금 보내기는 30초 명령이 끝나기 전에 끼어든다',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'resume-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  t.mock.timers.enable({apis:['setTimeout','Date'],now:1000});
  const calls=[],started=Promise.withResolvers(),second=Promise.withResolvers();
  const key='villager:example';
  let finished=false,stored=false;
  const send=createConversationSender({
    cli:'mock',target:'example',getState:async()=> 'idle',latestSequence:()=>17,
    wait:ms=>ms===300?new Promise(resolve=>setTimeout(resolve,ms)):Promise.resolve(),
    wasSaved:(target,before,text)=>stored&&target==='example'&&before===17&&text==='첫 글',
    run:async(_,args)=>{
      calls.push([args[1],args.at(-1),Date.now()]);
      if(args[1]==='resume'){
        started.resolve();
        await new Promise(resolve=>setTimeout(resolve,30000));
        finished=true;
      }
      return {stdout:'{"status":"ok"}'};
    }
  });
  const box=createOutbox({file:join(dir,'box'),deliver:m=>send({id:m.id,text:m.text,now:m.mode==='now'}),
    onChange:m=>{if(m?.text==='후속'&&m.state==='sent')second.resolve();}});
  const first=await box.add({key,text:'첫 글'});
  const tick=box.tick();
  await started.promise;
  await box.add({key,text:'후속',mode:'now'});
  await box.tick();
  assert.equal(calls.length,1);
  stored=true;
  t.mock.timers.tick(300);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(first.state,'sent');
  await tick;
  await second.promise;
  assert.deepEqual(calls,[['resume','첫 글',1000],['steer','후속',1300]]);
  assert.equal(finished,false);
  assert.equal((await send({id:first.id,text:first.text})).status,'saved');
  assert.equal(calls.length,2);
  t.mock.timers.tick(30000);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(finished,true);
  assert.equal(calls.length,2);
});

test('저장 미확인 중에는 줄을 유지하고 명령 실패 뒤 기존 결과를 반환한다',async()=>{
  const command=Promise.withResolvers(),poll=Promise.withResolvers();
  let checks=0,calls=0;
  const send=createConversationSender({cli:'mock',target:'example',getState:async()=> 'idle',
    latestSequence:()=>10,wasSaved:()=>{checks++;return false;},
    run:()=>{calls++;return command.promise;},
    wait:async ms=>{if(ms===300&&checks){poll.resolve();await command.promise.catch(()=>{});}}});
  const first=send({id:crypto.randomUUID(),text:'확인 전'});
  await poll.promise;
  assert.equal((await send({id:crypto.randomUUID(),text:'다음',now:true})).status,'busy');
  command.reject(new Error('timeout'));
  assert.equal((await first).status,'unconfirmed');
  assert.equal(calls,1);
});

test('저장 확인 뒤 명령이 늦게 실패해도 성공을 뒤집거나 같은 글을 다시 보내지 않는다',async()=>{
  const command=Promise.withResolvers(),calls=[];
  const send=createConversationSender({cli:'mock',target:'example',getState:async()=> 'idle',
    latestSequence:()=>20,wasSaved:()=>true,wait:async()=>{},
    run:(_,args)=>{calls.push(args[1]);return calls.length===1?command.promise:Promise.resolve({stdout:'{}'});}});
  const a={id:crypto.randomUUID(),text:'먼저 저장'};
  assert.equal((await send(a)).status,'saved');
  command.reject(new Error('late exit'));
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal((await send(a)).status,'saved');
  assert.equal((await send({id:crypto.randomUUID(),text:'새 글',now:true})).status,'saved');
  assert.deepEqual(calls,['resume','resume']);
});
