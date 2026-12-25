import test from 'node:test';
import assert from 'node:assert/strict';
import {cleanResult,firstPart,summaryItems} from '../office/src/talk-view.js';
test('보고 결론에서 부탁 번호·커밋·시험 숫자 괄호를 뗀다',()=>{
  assert.equal(cleanResult('[부탁 aaaa1111] 재현 두 건 모두 고쳐 저장했습니다(demo abc1234, 시험 3개).'),'재현 두 건 모두 고쳐 저장했습니다.');
  assert.equal(cleanResult('마을 활동에 받은 일이 보입니다'),'마을 활동에 받은 일이 보입니다');
});
test('긴 답은 첫 문단만',()=>{
  const f=firstPart('결론 한 줄이에요.\n\n**자세히**\n- 근거');assert.equal(f.text,'결론 한 줄이에요.');assert.equal(f.more,true);
  assert.equal(firstPart('짧은 답').more,false);
});
test('요약: 대표님 말·AI 답·보고만, 업무 전달·지켜보기·출처 모를 자동 전달은 뺌',()=>{
  const items=[
    {t:'me',m:{source:'human',text:'넵'}},{t:'me',m:{text:'허락'}},{t:'me',m:{text:'[부탁 · orca:x에게서] 일'}},{t:'me',work:true,m:{text:'일'}},
    {t:'h',h:{role:'assistant',text:'답'}},{t:'h',h:{role:'assistant',partial:true,text:'…'}},{t:'h',work:true,h:{role:'assistant',text:'업무 답'}},
    {t:'r',r:{result:'결론'}},{t:'r',r:{result:'[시그렌 지켜보기 결과] 남의 결과'}}];
  assert.deepEqual(summaryItems(items).map(x=>x.m?.text||x.h?.text||x.r?.result),['넵','허락','답','결론']);
});
import {myLine} from '../office/src/talk-view.js';
test('요약에서 대표님 말은 머리말·AI용 안내를 뗀다',()=>{
  assert.equal(myLine('[대표님 건의 · 약속 bbbb2222] 「글씨를 크게」\n건의 장부에 적어 뒀어요. promise edit …'),'글씨를 크게');
  assert.equal(myLine('[대표님 · 약속 bbbb2222] 「글씨를 크게」에 대해: 허락'),'「글씨를 크게」 · 허락');
  assert.equal(myLine('허락'),'허락');
});
test('요약: 부탁 결과 보고(업무 기록)도 시간순으로 보이고, 한글 없는 혼잣말은 숨김',()=>{
  const items=[{t:'me',at:1,m:{source:'human',text:'넵'}},{t:'h',at:3,h:{role:'assistant',text:'Good enough. Save into repo.'}},{t:'h',at:4,h:{role:'assistant',text:'동선도를 만들었어요.'}}];
  const work=[{t:'r',at:2,work:true,r:{result:'동선도 저장'}},{t:'me',at:2,work:true,m:{text:'[부탁 · x에게서] 일'}}];
  assert.deepEqual(summaryItems(items,work).map(x=>x.m?.text||x.h?.text||x.r?.result),['넵','동선도 저장','동선도를 만들었어요.']);
});
test('긴 답은 max자에서 줄임표로 자르고 더 보기 표시를 켠다',()=>{
  const result=firstPart('가나다라마바사',5);
  assert.equal(result.text,'가나다라…');
  assert.equal(result.more,true);
});
test('출처가 없는 옛 지켜보기 입력과 출처 불명 사용자 기록은 요약에서 뺀다',()=>{
  const items=[
    {t:'me',at:1,m:{text:'[시그렌 지켜보기] 자동 알림'}},
    {t:'me',at:2,m:{text:'일반 질문'}},
    {t:'h',at:3,h:{role:'user',text:'출처 없는 입력'}},
    {t:'h',at:4,h:{role:'user',source:'human',text:'직접 입력'}}
  ];
  assert.deepEqual(summaryItems(items).map(item=>item.m?.text||item.h?.text),['일반 질문','직접 입력']);
});
