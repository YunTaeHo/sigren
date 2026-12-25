import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createOrdersRoutes} from './routes-orders.mjs';
import {createOutbox} from './outbox.mjs';
import {batchWire,documentParts} from './delivery-document.mjs';

test('업무 중 기본 전송은 연속 입력을 한 번에 보내고 명시한 대기·자동 메시지는 남긴다',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'direct-enter-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const id='fakeuser',provider='villager',key=provider+':'+id;
 let running=true;
 const turn=()=>({running,turnId:'test'});
 const calls=[];
 const box=createOutbox({file:join(dir,'test.json'),turnOf:turn,deliver:async(m,batch)=>{
  const parts=documentParts(batchWire(batch,m.mode==='now'),new Map(batch.map(x=>[x.id,x])));
  calls.push([m.mode,...parts.map(x=>x.text)]);
  return {status:'accepted'};
 }});
 await box.add({key,text:'업무',villager:{kind:'request'}});
 await box.add({key,text:'자동',villager:{kind:'notice'}});
 const timers=t.mock.timers;
 timers.enable({apis:['setImmediate','setTimeout','Date'],now:Date.now()});
 const deliveries=[];
 const outbox={...box,tick(sessionKey){
  const completion=box.tick(sessionKey);
  deliveries.push(completion);
  return completion;
 }};
 const route=createOrdersRoutes({outbox,json:(_,o)=>o,readJsonBody:async body=>({body}),sessionWork:{turn}});
 const post=(text,mode,clientReqId)=>route({pathname:'/api/session/order',office:true,sameOriginWrite:()=>true,
  req:{method:'POST',headers:{'x-sigren-action':'session-order'},id,provider,text,mode,clientReqId}});
 const held='[약속 11223344] 나중에';
 await post(held,'hold','deferred-1');
 timers.tick(0);
 assert.equal(deliveries.length,1);
 await deliveries.shift();
 assert.deepEqual(calls,[]);
 const a=await post('[약속 11223344] 먼저',undefined,'direct-01');
 const b=await post('다음','now','direct-02');
 const retry=await post('다음','now','direct-02');
 assert.equal(a.mode,'now');assert.equal(b.outboxId,retry.outboxId);
 assert.equal(deliveries.length,0);
 timers.tick(180);
 assert.equal(deliveries.length,1);
 await deliveries.shift();
 assert.deepEqual(calls,[['now','[약속 11223344] 먼저','다음']]);
 const sent=box.list().filter(m=>m.state==='sent');
 assert.equal(sent.length,2);
 for(const m of sent)assert.ok(m.nowAt>=m.at&&m.dispatchAt>=m.nowAt&&m.doneAt>=m.dispatchAt);
 assert.deepEqual(box.list().filter(m=>m.state==='waiting').map(m=>m.text),['업무','자동',held]);
 running=false;await box.tick();assert.deepEqual(calls[1],['hold',held]);
});
