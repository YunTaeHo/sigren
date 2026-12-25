import test from 'node:test';
import assert from 'node:assert/strict';
import {buildModel} from '../office/src/model.js';

const id='Session000000007';
const key='villager:'+id;
const label='[안전][팀장] 신고 처리';
const village=(current,teamHeads)=>buildModel({work:{villager:{current}}},undefined,{teamHeads});
const headsOf=model=>model.sessions.filter(session=>session.head==='safety').map(session=>session.key);

test('안전팀은 연결해 둔 팀장만 선택하고 이름이 같은 회차와 구분한다',()=>{
  const round={id:'round001',label,parent:id,status:'running'};
  const model=village([round,{id,label,status:'idle'}],{safety:id,cs:'Session000000008'});
  assert.deepEqual(headsOf(model),[key]);
  assert.ok(!model.sessions.find(session=>session.id==='round001').head);
  assert.equal(model.sessions.find(session=>session.head==='cs').key,'villager:Session000000008');
});

test('목록에 없는 동안에도 대행이나 회차를 팀장으로 고르지 않는다',()=>{
  assert.deepEqual(headsOf(village([],{safety:id})),[key]);
  assert.deepEqual(headsOf(village([{id:'round001',label,status:'running'}],{})),[]);
});
