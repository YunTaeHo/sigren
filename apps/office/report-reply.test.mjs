import test from 'node:test';
import assert from 'node:assert/strict';
import {reportReply,withReport} from './src/report-reply.js';
test('선택한 보고를 고정하고 이후 보고나 내부 번호·근거는 인용하지 않는다',()=>{
  const r={at:Date.UTC(2026,11,21,18),result:'[부탁 12345678] 첫 보고',why:'내부 근거'};
  const selected=reportReply(r);
  r.result='다음 보고';
  assert.equal(withReport(selected,'어떻게 됐나요?'),'[보고에 답장 · 2026-12-22 03:00:00] 「첫 보고」\n어떻게 됐나요?');
  assert.equal(withReport(null,'일반 대화'),'일반 대화');
});
test('시각 누락은 인용하지 않고 긴 보고는 한 줄만 붙인다',()=>{
  assert.equal(reportReply({result:'미확인'}),null);
  const r=reportReply({at:1,result:'요약\n'+'가'.repeat(300)});
  assert.equal(r.title.length,101);
  assert.ok(!r.title.includes('\n'));
});
