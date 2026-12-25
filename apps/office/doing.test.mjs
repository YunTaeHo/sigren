import test from 'node:test';
import assert from 'node:assert/strict';
import {CREW_WORKING, doingLine, humanName, humanText} from './src/doing.js';

test('오르카 메모 구분자와 배치·상태 머리말을 떼고 첫 문장만 남긴다', () => {
  const base = {zone: 'work', key: 'villager:other', name: '담당자'};
  assert.equal(doingLine({...base, doing: '[배치 안내]… · 수정함 · 화면 간격을 고쳤어요. 다음 일 준비 중'}), '화면 간격을 고쳤어요');
  assert.equal(doingLine({...base, doing: '[지시] 읽기만 했음 · 코드 구조를 확인함 - 끝'}), '코드 구조를 확인함');
  assert.equal(doingLine({...base, doing: '[부탁] 대기 중 3분 · 보고 내용을 정리함'}), '보고 내용을 정리함');
  assert.equal(doingLine({...base, doing: '시그렌 제작팀 · 실장(인사)가 배치한 안내'}), '');
  assert.equal(doingLine({...base, doing: '· 아주 긴 문장입니다'.repeat(5)}, 10), '아주 긴 문장입니…');
});

test('쉬는 세션과 빈 값은 빈칸이고 일하는 제작팀만 일하는 중으로 보인다', () => {
  const crew = {key: 'orca:bbbb2222', provider: 'orca', workspace: 'sigren-dev', name: '[시그렌][개발] 시그렌 개발'};
  const other = {key: 'villager:other', provider: 'villager', name: '[Staff][PM] 담당자'};
  assert.equal(doingLine({...crew, zone: 'idle', doing: '확인 안 됨'}), '');
  assert.equal(doingLine({...crew, zone: 'work', doing: '확인 안 됨'}), CREW_WORKING);
  assert.equal(doingLine({...crew, zone: 'work', doing: ''}), CREW_WORKING);
  assert.equal(doingLine({...crew, zone: 'work', doing: '확인 안 됨 버그 수정 중'}), '확인 안 됨 버그 수정 중');
  assert.equal(doingLine({...other, zone: 'work', doing: '확인 안 됨'}), '확인 안 됨');
  assert.equal(doingLine(null), '');
  assert.equal(doingLine({...other, zone: 'work', doing: ''}), '');
});

test('사람 말만 남기면서 세션 번호·부탁 번호·영어 지시문·이슈 번호를 지운다', () => {
  const raw = 'villager:Session000000001 [부탁 1234abcd] #12 · #34 · DESIGN ONLY · 화면 정리 완료() []';
  assert.equal(humanText(raw), '화면 정리 완료');
  assert.equal(humanText('only english · 한글 유지 1234abcd-1234-5678-9abc-def012345678'), '한글 유지');
  assert.equal(humanText('orca:abc123def456 [약속 a1b2c3d4] 확인 완료'), '확인 완료');
  assert.equal(humanText('문장 끝 READ ONLY.'), '문장 끝');
});

test('사람 이름은 앞 태그를 지우고 한글이 없으면 기본값을 돌려준다', () => {
  assert.equal(humanName({name: '[시그렌][UI·UX] 화면 설계'}), '화면 설계');
  assert.equal(humanName({name: '[BOT] worker123456'}), '이름 없는 AI');
  assert.equal(humanName({name: ''}, '미상'), '미상');
});
