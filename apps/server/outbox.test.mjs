import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {createOutbox} from './outbox.mjs';
test('우체통: 성공·최종 실패·재시도·재시작',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'ob-'));const file=join(dir,'o.json');let t=1000;const now=()=>t;
  let out=['unavailable','unavailable','unavailable','unavailable'];const failed=[];
  const ob=createOutbox({file,now,deliver:async()=>({status:out.shift()}),onFail:m=>failed.push(m.id)});
  await ob.add({key:'villager:abcdefg',text:'a'});
  await ob.tick();t+=61000;await ob.tick();t+=301000;await ob.tick();
  assert.equal(ob.list()[0].state,'waiting');assert.equal(failed.length,0);
  t+=901000;await ob.tick();
  assert.equal(ob.list()[0].state,'failed');assert.equal(failed.length,1);
  out=['saved'];assert.equal(await ob.retry(ob.list()[0].id),true);await ob.tick();
  assert.equal(ob.list()[0].state,'sent');
  await ob.add({key:'orca:zzzzzzz',text:'b'});
  const ob2=createOutbox({file,now,deliver:async()=>({status:'accepted'})});await ob2.load();
  assert.equal(ob2.list().length,2);await ob2.tick();assert.equal(ob2.list()[1].state,'sent');
  assert.equal(ob2.view()['villager:abcdefg'][0].state,'sent');
  const rej=createOutbox({file:join(dir,'r.json'),now,deliver:async()=>({status:'rejected'})});await rej.add({key:'villager:abcdefg',text:'c'});await rej.tick();assert.equal(rej.list()[0].state,'failed');
});

test('우체통: 대화마다 동시에, 같은 대화는 순서대로',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'ob-'));let t=1000;const now=()=>t;const started=[];let release;const gate=new Promise(r=>release=r);
  const ob=createOutbox({file:join(dir,'p.json'),now,deliver:async m=>{started.push(m.text);await gate;return {status:'saved'};}});
  await ob.add({key:'villager:aaaaaaa',text:'a1'});await ob.add({key:'villager:aaaaaaa',text:'a2'});await ob.add({key:'villager:bbbbbbb',text:'b1'});
  const run=ob.tick();for(let i=0;i<50&&started.length<2;i++)await new Promise(r=>setTimeout(r,5));
  assert.deepEqual(started.sort(),['a1','b1']);
  release();await run;await ob.tick();
  assert.deepEqual(ob.list().map(m=>m.state),['sent','sent','sent']);
});

test('전달기: 실패는 기억하지 않고 다시 보낸다, 상태가 낯설면 대기열로',async()=>{
  const {createConversationSender}=await import('./villager-conversation-send.mjs');
  let state='suspended';const calls=[];let saved=false;
  const send=createConversationSender({cli:'villager',target:'AAAAAAAA',getState:async()=>state,latestSequence:()=>5,wasSaved:()=>saved,wait:async()=>{},
    run:async(c,a)=>{calls.push(a[1]);return {stdout:JSON.stringify({status:'queued'})};}});
  const id='11111111-1111-1111-1111-111111111111';
  assert.equal((await send({id,text:'hi'})).status,'queued');assert.equal(calls[0],'queue');
  assert.equal((await send({id,text:'hi'})).status,'queued');assert.equal(calls.length,1); // 성공은 다시 안 보냄
  const id2='22222222-2222-2222-2222-222222222222';state='idle';
  const s2=createConversationSender({cli:'villager',target:'AAAAAAAA',getState:async()=>state,latestSequence:()=>5,wasSaved:()=>saved,wait:async()=>{},run:async()=>{throw new Error('x');}});
  assert.equal((await s2({id:id2,text:'yo'})).status,'unconfirmed');
  saved=true;assert.equal((await s2({id:id2,text:'yo'})).status,'saved'); // 그사이 저장됐으면 다시 안 보냄
});

test('우체통: 30분 안 같은 대화·같은 말은 한 번만',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'ob-'));let t=1000;const ob=createOutbox({file:join(dir,'d.json'),now:()=>t,deliver:async()=>({status:'saved'})});
  const a=await ob.add({key:'villager:aaaaaaa',text:'같은 말'});const b=await ob.add({key:'villager:aaaaaaa',text:'같은 말'});
  assert.equal(b.duplicate,true);assert.equal(b.id,a.id);assert.equal(ob.list().length,1);
  t+=31*60000;await ob.add({key:'villager:aaaaaaa',text:'같은 말'});assert.equal(ob.list().length,2);
});

test('기다리는 말은 20건이 넘어도 모두 보인다',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'ob-'));const ob=createOutbox({file:join(dir,'v.json'),ready:()=>false,deliver:async()=>({status:'accepted'})});
  for(let i=0;i<25;i++)await ob.add({key:'villager:aaaaaaa',text:'기다리는 말 '+i,mode:'hold',villager:{from:'human',kind:'instruction'}});
  assert.equal(ob.view()['villager:aaaaaaa'].length,25);
});

test('우체통: 중복 요청 병합 저장 실패 시 되돌리고 재시도 때 다시 저장한다',async()=>{
  const {mkdir,rmdir,rm}=await import('node:fs/promises');
  const dir=await mkdtemp(join(tmpdir(),'ob-dup-'));const file=join(dir,'o.json');
  try{
    const ob=createOutbox({file,deliver:async()=>({status:'saved'})});
    const first=await ob.add({key:'villager:aaaaaaa',text:'같은 말'});
    await mkdir(file+'.tmp');
    await assert.rejects(()=>ob.add({key:'villager:aaaaaaa',text:'같은 말',reqId:'req-2'}));
    await rmdir(file+'.tmp');
    assert.equal(Object.hasOwn(ob.list()[0],'reqIds'),false);
    const retry=await ob.add({key:'villager:aaaaaaa',text:'같은 말',reqId:'req-2'});
    assert.equal(retry.duplicate,true);
    assert.equal(retry.id,first.id);
    const reloaded=createOutbox({file,deliver:async()=>({status:'saved'})});
    await reloaded.load();
    assert.deepEqual(reloaded.list()[0].reqIds,['req-2']);
    await ob.tick();
    await mkdir(file+'.tmp');
    await assert.rejects(()=>ob.add({key:'villager:aaaaaaa',text:'같은 말',reqId:'req-3'}));
    await rmdir(file+'.tmp');
    assert.equal(ob.list().length,1);
    assert.deepEqual(ob.list()[0].reqIds,['req-2']);
  }finally{await rm(dir,{recursive:true,force:true});}
});
