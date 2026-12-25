import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createWatches} from './watches.mjs';
import {createOutbox} from './outbox.mjs';

const requester='villager:requester1';
const worker='villager:worker0001';
const stranger='villager:stranger01';
const ask=(text,extra)=>({kind:'ask',key:requester,to:worker,text,...extra});

async function fixture(t,options={}){
 const directory=await mkdtemp(join(tmpdir(),'staff-test-'));
 t.after(()=>rm(directory,{recursive:true,force:true}));
 const sent=[],woke=[];
 let clock=100;
 const open=()=>createWatches({
  file:join(directory,'watches'),now:()=>++clock,checkRecipient:async()=>true,
  send:async(...args)=>String(sent.push(args)),wake:async(...args)=>{woke.push(args);},...options,
 });
 return {directory,open,watches:open(),sent,woke};
}

test('점검 부탁도 고른 담당자에게 그대로 간다',async t=>{
 const {watches,sent}=await fixture(t);
 await watches.add(ask('[종합 점검] 대화창'));
 assert.deepEqual(sent.map(([target])=>target),[worker]);
});
test('받음 전용은 본인 확인만으로 종결, 결과가 필요한 일반 부탁은 유지',async t=>{
 const {watches,woke,sent}=await fixture(t);
 for(const body of [ask('공지. 받음만 남기면 돼요.'),ask('안내',{receiptOnly:true}),ask('받음만으로 끝내지 말고 결과 주세요')]){
  const {id}=await watches.add(body);
  assert.equal((await watches.add({key:stranger,kind:'ack',id})).status,403);
  await watches.add({key:worker,kind:'ack',id});
 }
 await watches.tick();
 assert.deepEqual((await watches.all()).map(item=>item.state),['fired','fired','watching']);
 assert.doesNotMatch(sent[0][1],/끝나면/);
 assert.equal(woke.length,0);
});
test('전달하지 못한 부탁은 다시 보내지 않고 부탁한 쪽에 한 번만 알린다',async t=>{
 const {watches,open,sent,woke}=await fixture(t,{sendState:()=>'failed'});
 await watches.add(ask('보고함을 확인해 주세요'));
 await watches.tick();
 await open().tick();
 assert.equal(sent.length,1);
 assert.equal(woke.length,1);
 assert.equal(woke[0][0],requester);
 assert.match(woke[0][1],/전달 상태 확인 필요/);
});
test('우체통이 전송 결과 불명을 자동 재시도하지 않음',async t=>{
 const {directory}=await fixture(t);
 let attempts=0,clock=1;
 const box=createOutbox({file:join(directory,'outbox'),now:()=>clock,deliver:async()=>{attempts++;return {status:'unconfirmed'};}});
 await box.add({key:worker,text:'test',dedupKey:'route-1'});
 await box.tick();
 clock+=999999;
 await box.tick();
 assert.equal(attempts,1);
 assert.equal(box.list()[0].state,'failed');
});
