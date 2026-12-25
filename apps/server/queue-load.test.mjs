import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createOutbox} from './outbox.mjs';

test('6시간 과부하에서 일반 대표 메시지 중앙 대기가 AI보다 짧고 누락·중복 없음',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'queue-load-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const waits={human:[],ai:[],notice:[],now:[]};
 for(const seed of [7,11,23]){
  let s=seed,clock=1e9,end=0,n=0;
  const random=()=>(s=s*16807%2147483647)/2147483647;
  const pending=new Map();
  const box=createOutbox({file:join(dir,String(seed)),now:()=>clock,autoRetry:false,
   turnOf:()=>({running:clock<end}),deliver:async(_,batch)=>{
    for(const m of batch){
     const kind=pending.get(m.id);
     if(!kind)throw Error('중복 인계');
     waits[kind].push((clock-m.at)/60000);
     pending.delete(m.id);
    }
    if(clock>=end)end=clock+60000*(1+random()*4);
    return {status:'accepted'};
   }});
  // 10초마다 도착 여부를 뽑고 6시간 후에는 남은 줄만 비운다.
  for(let i=0;i<14*360;i++){
   clock+=10000;
   if(i<6*360)for(const [kind,rate] of Object.entries({human:.028,now:.004,ai:.02,notice:.008})){
    if(random()>=rate*1.1)continue;
    const villager=['human','now'].includes(kind)?{kind:'instruction',from:'human'}:{kind:'request',ackOnly:kind==='notice'};
    const m=await box.add({key:'orca:sample',text:kind+n++,villager,mode:kind==='now'?'now':undefined});
    pending.set(m.id,kind);
   }
   await box.tick();
  }
  assert.equal(pending.size,0);
  assert.ok(box.list().every(m=>m.state==='sent'&&m.tries===1));
 }
 const median=xs=>xs.sort((a,b)=>a-b)[xs.length>>1];
 const h=median(waits.human),a=median(waits.ai);
 t.diagnostic('중앙 대기(분) 대표 '+h.toFixed(1)+' AI '+a.toFixed(1)+' / 건수 '+JSON.stringify(Object.fromEntries(Object.entries(waits).map(([k,v])=>[k,v.length]))));
 assert.ok(h<a);
 assert.ok(Math.max(...waits.now)<=10/60,'몫 보장 차례와 겹쳐도 다음 10초 주기까지 전달');
});
