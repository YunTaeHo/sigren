import test from 'node:test';
import assert from 'node:assert/strict';
import {lookActivity,tagRank,compactTags,ACT_KINDS,ACT_LOOK,tagText} from '../office/src/activity-look.js';

test('모든 kind에 모양·짧은 글·동작이 있다',()=>{
  assert.equal(ACT_KINDS.length,6);
  for(const k of ACT_KINDS){const l=ACT_LOOK[k];assert.ok(l.mark&&l.short&&l.color&&l.pose,k);}
});
test('결과가 없으면 null(예전 모습 유지), 모르는 kind는 확인 안 됨',()=>{
  assert.equal(lookActivity(null),null);assert.equal(lookActivity(undefined),null);
  const u=lookActivity({kind:'mystery'});assert.equal(u.kind,'unknown');assert.equal(u.label,'확인 안 됨');assert.equal(u.pose,'stand');
});
test('식별자·원문이 섞인 글은 보이지 않고 기본 짧은 글로',()=>{
  const l=lookActivity({kind:'blocked',label:'멈춤 villager:Session000000002',detail:'부탁 aaaa1111-2222 확인'});
  assert.equal(l.label,'멈춤');assert.equal(l.detail,'');
  const ok=lookActivity({kind:'work',label:'업무 진행',detail:'활동 판정 만들기'});
  assert.equal(ok.detail,'활동 판정 만들기');assert.equal(ok.pose,'work');
});
test('멈춤은 동작 멎음, 쉬는 중은 앉기',()=>{
  assert.equal(lookActivity({kind:'blocked'}).pose,'still');
  assert.equal(lookActivity({kind:'idle'}).anim,'Sit_Floor_Idle');
});
test('이름표: 선택 > 멈춤 > 결정·보고 대기 > 새 보고, 붐비면 나머지만 접힘',()=>{
  const b=lookActivity({kind:'blocked'}),w=lookActivity({kind:'work'}),d=lookActivity({kind:'decisionWait'});
  assert.equal(tagRank(w,{selected:true}),0);assert.equal(tagRank(b),1);assert.equal(tagRank(d),2);assert.equal(tagRank(w,{unread:true}),3);assert.equal(tagRank(w),4);
  const five=compactTags([1,4,4,2,4].map(rank=>({rank})));
  assert.deepEqual(five.map(x=>x.compact),[false,true,true,false,true]);
  assert.ok(compactTags([4,4,4].map(rank=>({rank}))).every(x=>!x.compact));
});
test('이름표: 일하는 사람은 맡은 일, 쉬거나 멈춘 사람은 상태 이름만 보인다',()=>{
  const t=(kind,label,detail)=>tagText(lookActivity({kind,label,detail}));
  assert.equal(t('work','업무 진행','서버 자료 정리'),'서버 자료 정리');
  assert.equal(t('work','업무 진행',''),'업무 진행');
  assert.equal(t('idle','쉬는 중','어제 하던 일'),'쉬는 중');assert.equal(t('blocked','멈춤','이유'),'멈춤');
});
