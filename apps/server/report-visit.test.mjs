import test from 'node:test';
import assert from 'node:assert/strict';
import {buildModel} from '../office/src/model.js';
import {talkChannels} from '../office/src/talk-channels.js';

const key='villager:fake1234',at=1780000000000,id=key+'@'+at;
const report={at,result:'방문 보고',ask:{q:'확인할까요?'}};
const snap={work:{villager:{current:[{id:'fake1234',status:'idle'}]}},reports:{[key]:report}};
function unread(marks,legacy={},now=at){
  return buildModel(snap,now,{marks,legacy}).sessions.find(session=>session.key===key).unread;
}
test('읽음 조회 전·복원 후보·읽은 보고는 새 보고로 보이지 않는다',()=>{
  assert.equal(unread(null),false);
  assert.equal(unread({}, {[id]:true}),false);
  assert.equal(unread({[id]:{read:at}}),false);
  assert.equal(unread({[id]:{read:false}}, {[id]:true}),true);
});
test('나중에 보기는 미읽음을 유지하고, 사흘이 지난 보고는 새 보고가 아니다',()=>{
  assert.equal(unread({[id]:{later:at}}),true);
  assert.equal(unread({}, {},at+12*3600e3+1),true);
  assert.equal(unread({}, {},at+3*86400e3+1),false);
});
test('같은 담당자의 이전 읽음과 새 보고는 독립이며 열어 본 시각만 읽는다',()=>{
  assert.equal(unread({[key+'@'+(at-1)]:{read:at}}),true);
  const {results}=talkChannels({reports:[{...report,hist:[{...report,at:at-1}]}]});
  assert.deepEqual(results.map(x=>x.times),[[at]]);
  assert.equal(results[0].r.ask,'확인할까요?');
});
