import test from 'node:test';
import assert from 'node:assert/strict';
import { RULES_CORE, RULES_REF, RULES_VER, LIVE_SECTIONS } from './dict-v1.js';
import { validateMsg, renderForHuman, canonicalAskKey, applyLivePatch } from './msg-v1.js';

test('G1: done without ev is rejected', () => {
  const r = validateMsg({ v: 1, kind: 'done', status: 'ok', goal: '수정 완료', ev: [], unk: [] });
  assert.equal(r.ok, false);
  assert.equal(r.status, 400);
  assert.deepEqual(r.missing, ['ev']);
});

test('G2: missing unk is rejected; claim-only done with unk:[] warns', () => {
  const miss = validateMsg({ v: 1, kind: 'prog', goal: '진행 중' });
  assert.equal(miss.ok, false);
  assert.ok(miss.missing.includes('unk'));

  const claimOnly = validateMsg({
    v: 1,
    kind: 'done',
    status: 'ok',
    goal: '테스트 통과',
    ev: [{ t: 'cmd', at: 'node --test', out: '10 pass' }],
    unk: [],
  });
  assert.equal(claimOnly.ok, true);
  assert.equal(claimOnly.badge, 'claimed');
  assert.ok(claimOnly.warnings.some((w) => w.code === 'claim_only_done'));
});

test('G3: stale rv sets staleRef + latestCanon', () => {
  const r = validateMsg({
    v: 1,
    kind: 'dec',
    rv: 'r0',
    goal: '선택 요청',
    unk: [],
    ask: { q: '어느 안?', opts: ['A', 'B'], rec: 0 },
  });
  assert.equal(r.ok, true);
  assert.equal(r.staleRef, true);
  assert.ok(r.latestCanon);
});

test('G4: invalid enums and oversized ask.opts rejected', () => {
  assert.equal(validateMsg({ v: 1, kind: 'magic', unk: [] }).ok, false);
  assert.equal(validateMsg({ v: 1, kind: 'ask', goal: 'hi', ban: ['nope'], unk: [] }).ok, false);
  assert.equal(validateMsg({ v: 1, kind: 'prog', ev: [{ t: 'guess', at: 'x', out: 'y' }], unk: [] }).ok, false);
  assert.equal(validateMsg({ v: 1, kind: 'dec', goal: 'q', unk: [], ask: { q: '?', opts: ['1', '2', '3', '4', '5'] } }).ok, false);
  assert.equal(validateMsg({ v: 1, kind: 'dec', goal: 'q', unk: [], ask: { q: '?', opts: ['a'.repeat(81)] } }).ok, false);
});

test('secret filter rejects tokens and DB URLs in ev.out', () => {
  const r1 = validateMsg({ v: 1, kind: 'done', goal: '확인', ev: [{ t: 'api', at: 'x', out: 'sk-1234567890abcdef' }], unk: [] });
  assert.equal(r1.ok, false);
  assert.equal(r1.error, 'secret_detected');
  const r2 = validateMsg({ v: 1, kind: 'done', goal: '확인', ev: [{ t: 'db', at: 'x', out: 'postgres://user:pass@host/db' }], unk: [] });
  assert.equal(r2.ok, false);
  assert.equal(r2.error, 'secret_detected');
});

test('G6: verifyEv elevates badge to verified or flags mismatch', () => {
  const ok = validateMsg(
    { v: 1, kind: 'done', status: 'ok', goal: '파일 확인 2건', ev: [{ t: 'file', at: 'a.js:1', out: '2건' }], unk: [] },
    { verifyEv: () => ({ verified: true, why: 'file_exists' }) },
  );
  assert.equal(ok.badge, 'verified');
  assert.equal(ok.badgeKo, '기계 확인됨');

  const bad = validateMsg(
    { v: 1, kind: 'done', status: 'ok', goal: '파일 확인', ev: [{ t: 'file', at: 'missing.js:1', out: 'ok' }], unk: [] },
    { verifyEv: () => ({ verified: false, mismatch: true, why: 'missing' }) },
  );
  assert.equal(bad.badge, 'unconfirmed');
  assert.ok(bad.warnings.some((w) => w.code === 'ev_mismatch'));

  const partial = validateMsg(
    { v: 1, kind: 'done', status: 'ok', goal: '파일 2건', ev: [{ t: 'file', at: 'a.js:1', out: 'ok' }, { t: 'cmd', at: 'test', out: '2건' }], unk: [] },
    { verifyEv: (e) => (e.t === 'file' ? { verified: true } : { verified: false }) },
  );
  assert.equal(partial.badge, 'claimed');
});

test('G7 & G8: number mismatch and negation mismatch warnings', () => {
  const g7 = validateMsg({
    v: 1,
    kind: 'done',
    status: 'ok',
    goal: '1/2 기준 3건 중 5건 통과',
    ev: [{ t: 'cmd', at: 'test', out: '15건 중 3건 통과' }],
    unk: [],
  });
  assert.ok(g7.warnings.some((w) => w.code === 'num_unmatched' && w.nums.includes('5') && !w.nums.includes('1') && !w.nums.includes('2')));

  const g7comma = validateMsg({
    v: 1,
    kind: 'done',
    status: 'ok',
    goal: '총 1,234건 확인',
    ev: [{ t: 'cmd', at: 'q', out: '1234건' }],
    unk: [],
  });
  assert.ok(!g7comma.warnings.some((w) => w.code === 'num_unmatched'));

  const g8zero = validateMsg({
    v: 1,
    kind: 'done',
    status: 'ok',
    goal: '빌드 성공',
    ev: [{ t: 'cmd', at: 'build', out: '완료, 실패 0건, 오류 없음' }],
    unk: [],
  });
  assert.ok(!g8zero.warnings.some((w) => w.code === 'negation_mismatch'));

  const g8 = validateMsg({
    v: 1,
    kind: 'done',
    status: 'ok',
    goal: '빌드 성공',
    ev: [{ t: 'cmd', at: 'build', out: 'error: build failed' }],
    unk: [],
  });
  assert.ok(g8.warnings.some((w) => w.code === 'negation_mismatch'));

  const g8rev = validateMsg({
    v: 1,
    kind: 'block',
    status: 'fail',
    goal: '배포 실패',
    ev: [{ t: 'cmd', at: 'deploy', out: '모두 통과 완료' }],
    unk: [],
  });
  assert.ok(g8rev.warnings.some((w) => w.code === 'negation_mismatch'));
});

test('renderForHuman translates codes to plain Korean', () => {
  const h = renderForHuman({
    v: 1,
    kind: 'ask',
    goal: '시그렌 검토',
    ban: ['prodW', 'merge'],
    ev: [{ t: 'file', at: 'sigren.mjs:1286', out: 'live.last' }],
    unk: ['모바일 실기기'],
    ask: { q: '진행할까요?', opts: ['예', '아니오'], rec: 0 },
  });
  assert.equal(h.kindKo, '부탁');
  assert.ok(h.bansKo.includes('운영 쓰기 금지'));
  assert.ok(h.bansKo.includes('머지 금지'));
  assert.equal(h.unk, '모바일 실기기');
});

test('canonicalAskKey ignores dynamic id and rv', () => {
  const a = canonicalAskKey({ v: 1, kind: 'ask', id: 'aaaa1111', rv: 'r1', goal: '검토 요청', do: ['D1 확인'], ref: ['/a', '/b'] });
  const b = canonicalAskKey({ v: 1, kind: 'ask', id: 'bbbb2222', rv: 'r2', goal: '검토 요청', do: ['D1 확인'], ref: ['/b', '/a'] });
  assert.equal(a, b);
});

test('applyLivePatch merges every section and requests full on bootId change or seq gap', () => {
  assert.equal(LIVE_SECTIONS.length, 3);
  const fullData = Object.fromEntries(LIVE_SECTIONS.map((k) => [k, { v: 1 }]));
  const rev = Object.fromEntries(LIVE_SECTIONS.map((k) => [k, 1]));
  let s = applyLivePatch(null, 'full', { bootId: 'bootA', seq: 0, rev, data: fullData });
  assert.equal(s.needFull, false);
  s = applyLivePatch(s, 'patch', { bootId: 'bootA', seq: 1, rev: { reports: 2 }, patch: { reports: { v: 2 } } });
  assert.equal(s.needFull, false);
  assert.equal(s.data.reports.v, 2);
  assert.equal(s.data.outbox.v, 1);

  const gap = applyLivePatch(s, 'patch', { bootId: 'bootA', seq: 3, rev: { reports: 3 }, patch: { reports: { v: 3 } } });
  assert.equal(gap.needFull, true);

  const reboot = applyLivePatch(s, 'patch', { bootId: 'bootB', seq: 2, rev: { reports: 3 }, patch: { reports: { v: 3 } } });
  assert.equal(reboot.needFull, true);
});

test('반복 호출은 짧은 핵심 규칙만 보내고 전체 규칙보다 작다', () => {
  const longestCoreBytes = 695;
  const fullBytes = Buffer.byteLength(RULES_CORE + '\n\n' + RULES_REF, 'utf8');
  const coreBytes = Buffer.byteLength(RULES_CORE, 'utf8');
  assert.equal(RULES_VER, 'r2');
  assert.ok(coreBytes < fullBytes);
  assert.ok(coreBytes <= longestCoreBytes, `core rules grew to ${coreBytes} bytes`);
});
