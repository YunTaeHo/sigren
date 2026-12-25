import test from 'node:test';
import assert from 'node:assert/strict';
import {activityFor} from '../office/src/village-activity.js';

const S=(key,extra)=>({key,name:'[개발][담당] '+key,status:'running',group:'running',...extra});
test('휴식·멈춤·답변 대기',()=>{
  assert.equal(activityFor(S('x',{status:'done',group:'recent'})).kind,'idle');
  assert.deepEqual(activityFor(S('x',{status:'failed',group:'attention'})),{kind:'blocked',label:'멈춤',detail:'오류'});
  assert.equal(activityFor(S('x',{status:'waiting',group:'waiting'})).kind,'reportWait');
});
test('누락 후 복귀: 목록에 없을 땐 확인 안 됨, 돌아오면 실제 상태',()=>{
  assert.equal(activityFor({key:'x',synth:true}).kind,'unknown');
  assert.equal(activityFor({key:'x',status:'weird',group:'attention'}).kind,'unknown');
  assert.equal(activityFor(S('x')).kind,'work');
  assert.equal(activityFor(null).kind,'unknown');
});
test('상세 글에 식별자 없음',()=>{
  const activity=activityFor(S('villager:z',{doing:'행사 기준 확인 중 villager:Session000000002'}));
  assert.ok(!/villager:|Session0/.test(activity.detail),activity.detail);
});
