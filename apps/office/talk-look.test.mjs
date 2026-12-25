import test from 'node:test';
import assert from 'node:assert/strict';
import {LOOK_KEY,simpleTimeline} from './src/talk-look.js';
const mine=(at,state='sent')=>({t:'me',at,m:{source:'human',state}});
const rep=(at,ask='')=>({t:'r',at,r:{result:'끝',ask}});
test('보고 완료 표시는 빼고 말과 답은 순서대로 모두 남긴다',()=>{
  const rows=[mine(1),{t:'h',at:2,h:{role:'assistant',partial:true}},rep(3),{t:'plain',at:4,role:'user'},mine(5,'failed')];
  assert.deepEqual(simpleTimeline(rows).map(x=>x.at),[1,2,4,5]);
});
test('마지막 말 뒤에 온 질문은 남고, 못 보낸 말이나 출처 모르는 말로는 사라지지 않는다',()=>{
  assert.deepEqual(simpleTimeline([rep(1,'옛 질문'),mine(2),rep(3,'새 질문')]).map(x=>x.at),[2,3]);
  assert.equal(simpleTimeline([rep(1,'질문'),mine(2,'failed'),{t:'plain',at:3,role:'user'}]).length,3);
  assert.deepEqual(simpleTimeline([rep(1,'질문'),{t:'h',at:2,h:{role:'user',source:'human'}}]).map(x=>x.at),[2]);
});
test('정할 것이 없다고 적은 보고는 질문으로 보이지 않는다',()=>{
  const asks=['','  ','없음','없습니다.','없음 · 참고만 해 주세요','정할 것은 없습니다','없음 (결과만 확인)','없는 화면은 지울까요?','이대로 진행할까요?'];
  assert.deepEqual(simpleTimeline(asks.map((a,i)=>rep(i+1,a))).map(x=>x.r.ask),asks.slice(-2));
});
test('기본은 간단 보기, 저장한 선택은 새로고침 뒤에도 유지, 저장소가 막혀도 동작',async()=>{
  const box={};globalThis.localStorage={getItem:k=>box[k]??null,setItem:(k,v)=>{box[k]=v;}};
  const a=await import('./src/talk-look.js?a');assert.equal(a.talkLook(),'simple');
  a.setTalkLook('detail');assert.equal(box[LOOK_KEY],'detail');
  assert.equal((await import('./src/talk-look.js?b')).talkLook(),'detail');
  globalThis.localStorage={getItem(){throw Error();},setItem(){throw Error();}};
  const c=await import('./src/talk-look.js?c');assert.equal(c.talkLook(),'simple');c.setTalkLook('detail');assert.equal(c.talkLook(),'detail');
});
