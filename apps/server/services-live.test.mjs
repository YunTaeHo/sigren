import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {createLiveServices} from './services-live.mjs';
import {createStreamRoutes} from './routes-stream.mjs';

function makeLiveServices(){
 return createLiveServices({
  read:async()=>({}),
  villagerLocal:()=>({}),
  stage:async(_name,fn)=>fn(),
  watches:{all:async()=>[]},
  outbox:{view:()=>({})},
  reports:{view:()=>({})},
  villagerDoingCache:new Map(),
  villagerDoing:()=>null,
  targets:{villager:'ceo-session'},
  runtime:{},
 });
}

test('sseWrite removes destroyed, ended, and throwing clients and clears timer when last client drops',()=>{
 const service=makeLiveServices();
 let cleared=0;
 const destroyedClient={destroyed:true,writableEnded:false,write(){throw new Error('should not write');}};
 const endedClient={destroyed:false,writableEnded:true,write(){throw new Error('should not write');}};
 const throwingClient={destroyed:false,writableEnded:false,write(){throw new Error('ERR_STREAM_DESTROYED');}};
 const timer=setInterval(()=>{},60000);
 timer.unref?.();
 const originalClearInterval=globalThis.clearInterval;
 globalThis.clearInterval=value=>{
  if(value===timer)cleared+=1;
  return originalClearInterval(value);
 };
 try{
  service.live.clients.add(destroyedClient);
  service.live.clients.add(endedClient);
  service.live.clients.add(throwingClient);
  service.live.timer=timer;

  service.sseWrite(destroyedClient,': ping\n\n');
  assert.equal(service.live.clients.has(destroyedClient),false);
  assert.equal(service.live.clients.size,2);
  assert.equal(service.live.timer,timer);
  assert.equal(cleared,0);

  service.sseWrite(endedClient,': ping\n\n');
  assert.equal(service.live.clients.has(endedClient),false);
  assert.equal(service.live.clients.size,1);
  assert.equal(service.live.timer,timer);
  assert.equal(cleared,0);

  service.sseWrite(throwingClient,': ping\n\n');
  assert.equal(service.live.clients.size,0);
  assert.equal(service.live.timer,null);
  assert.equal(cleared,1);
 }finally{
  globalThis.clearInterval=originalClearInterval;
  originalClearInterval(timer);
 }
});

test('sseWrite keeps delivering to healthy clients after removing a dead client during livePush',async()=>{
 const service=makeLiveServices();
 const received=[];
 const deadClient={destroyed:true,writableEnded:false,write(){throw new Error('should not write');}};
 const healthyClient={destroyed:false,writableEnded:false,write(frame){received.push(frame);}};
 const timer=setInterval(()=>{},60000);
 timer.unref?.();
 try{
  service.live.clients.add(deadClient);
  service.live.clients.add(healthyClient);
  service.live.timer=timer;

  await service.livePush();

  assert.equal(service.live.clients.has(deadClient),false);
  assert.equal(service.live.clients.has(healthyClient),true);
  assert.equal(service.live.timer,timer);
  assert.equal(received.length,1);
  assert.match(received[0],/^id: /);
  assert.match(received[0],/event: full\n/);
 }finally{
  clearInterval(timer);
 }
});

test('/api/live does not start timer when initial sseWrite drops the only client',async()=>{
 const service=makeLiveServices();
 service.live.lastBody='{}';
 const handleStream=createStreamRoutes({
  json(){},
  targets:{villager:'ceo-session'},
  validId:()=>true,
  watches:{all:async()=>[]},
  live:service.live,
  sseWrite:service.sseWrite,
  livePush:service.livePush,
 });
 const req=Object.assign(new EventEmitter(),{method:'GET',headers:{}});
 const res={
  destroyed:false,
  writableEnded:false,
  writeHead(){},
  write(chunk){
   if(String(chunk).startsWith('retry:'))return;
   this.writableEnded=true;
   throw new Error('ERR_STREAM_DESTROYED');
  },
 };
 await handleStream({
  req,
  res,
  pathname:'/api/live',
  parsedUrl:new URL('http://127.0.0.1/api/live'),
  office:true,
 });
 assert.equal(service.live.clients.size,0);
 assert.equal(service.live.timer,null);
});
