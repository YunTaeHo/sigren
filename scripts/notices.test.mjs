import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {NOTICE_PATH,SUMMARY_PATH,buildNotices,buildSummary,shippedPackages} from './notices.mjs';

const saved=readFileSync(NOTICE_PATH,'utf8');

test('앱에 들어가는 패키지는 모두 판 번호와 함께 고지 파일에 있다',()=>{
  const missing=shippedPackages().filter(({name,version})=>!saved.includes(`\n${name} ${version}\n`));
  assert.deepEqual(missing,[]);
});

test('고지 파일은 설치된 패키지의 허락 원문과 같다',{skip:!existsSync(new URL('../apps/office/node_modules',import.meta.url))},()=>{
  assert.equal(saved,buildNotices(),'node scripts/notices.mjs로 다시 만들어 주세요');
});

test('저장소 맨 위의 고지 요약은 지금 패키지 목록과 같고 묶음에 없는 AI 그림을 적지 않는다',()=>{
  const summary=readFileSync(SUMMARY_PATH,'utf8');
  assert.equal(summary,buildSummary(),'node scripts/notices.mjs로 다시 만들어 주세요');
  for(const text of [summary,saved])assert.doesNotMatch(text,/이미지 생성 AI|guild_board/);
});
