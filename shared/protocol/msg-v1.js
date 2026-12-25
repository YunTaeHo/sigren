// Sigren Msg v1 단일 정본 스키마 · 검증기(G1~G8) · 사람 말 렌더러 · patch 병합기
import {
  MSG_VERSION,
  RULES_VER,
  RULES_DIFF,
  LATEST_CANON,
  MSG_KINDS,
  MSG_STATUSES,
  BAN_FLAGS,
  EV_TYPES,
  BADGE_KO,
  LIVE_SECTIONS,
  SECRET_PATTERNS,
} from './dict-v1.js';

const clip = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

const POSITIVE_RE = /(?:완료|성공|통과|해결|반영됨|수정됨|적용됨|끝남|됨(?:\.|!|\s|$)|ok\b|pass(?:ed)?\b)/i;
const NEGATIVE_RE = /(?:안\s*됨|실패|오류|에러|미통과|못\s*함|차단|불가|fail(?:ed)?\b|error\b|timeout\b)/i;

export function containsSecret(text) {
  const s = String(text ?? '');
  return SECRET_PATTERNS.some((re) => re.test(s));
}

function stripDatesAndCommas(text) {
  return String(text ?? '')
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, ' ')
    .replace(/\b\d{1,2}\/\d{1,2}\b/g, ' ')
    .replace(/(\d),(\d{3})/g, '$1$2');
}

function extractNumbers(text) {
  const clean = stripDatesAndCommas(text);
  const m = clean.match(/\d+(?:\.\d+)?/g);
  return m ? [...new Set(m)] : [];
}

function hasNumberToken(haystack, num) {
  const clean = stripDatesAndCommas(haystack);
  const esc = num.replace('.', '\\.');
  return new RegExp(`(?<!\\d)${esc}(?!\\d)`).test(clean);
}

const HARMLESS_ZERO_RE = /(?:실패|오류|에러|차단|미통과)\s*(?:0\s*건?|없음)|(?:0\s*(?:errors?|failed|failures?|blocked))|(?:(?:fail(?:ed)?|errors?)\s*[:=]?\s*0\b)/gi;

function hasMeaningfulNegative(text) {
  return NEGATIVE_RE.test(String(text ?? '').replace(HARMLESS_ZERO_RE, ' '));
}

/**
 * G1~G8 검증기:
 * - G1: kind === 'done' 이면 ev.length >= 1 필수
 * - G2: unk 항상 배열로 명시(누락 시 400). done + unk:[] + 전부 주장만 → 경고
 * - G3: rv / spec이 현행 정본과 다르면 staleRef: true + latestCanon
 * - G4: kind, status, ban[], ev[].t가 dict-v1 밖이면 거절 (+ ask.opts <=4, <=80자)
 * - Secret filter: 비밀값·토큰·DB URL 패턴 감지 시 400 secret_detected
 * - G6: verifyEv 콜백이 있으면 실물 확인 → verified / claimed / unconfirmed
 * - G7: 결론 문장 속 숫자가 ev.out에 없으면 경고(num_unmatched)
 * - G8: 결론 긍정 vs 근거 부정 방향 충돌 시 경고(negation_mismatch)
 */
export function validateMsg(msg, { currentRv = RULES_VER, verifyEv = null, resultText = '' } = {}) {
  const errors = [];
  const missing = [];
  const warnings = [];

  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) {
    return { ok: false, status: 400, error: 'invalid', missing: ['body'], warnings, staleRef: false, badge: 'unconfirmed', badgeKo: BADGE_KO.unconfirmed };
  }

  if (msg.v !== MSG_VERSION) {
    errors.push(`unsupported_version:${String(msg.v)}`);
  }

  // G4: dict-v1 검증
  if (!hasOwn(MSG_KINDS, msg.kind)) {
    errors.push(`invalid_kind:${String(msg.kind)}`);
  }
  if (msg.status !== undefined && msg.status !== null && !hasOwn(MSG_STATUSES, msg.status)) {
    errors.push(`invalid_status:${String(msg.status)}`);
  }
  if (msg.ban !== undefined) {
    if (!Array.isArray(msg.ban)) errors.push('invalid_ban');
    else {
      const bad = msg.ban.filter((b) => !hasOwn(BAN_FLAGS, b));
      if (bad.length) errors.push(`invalid_ban:${bad.join(',')}`);
    }
  }

  // ask.opts 규격
  if (msg.ask !== undefined && msg.ask !== null) {
    if (typeof msg.ask !== 'object' || Array.isArray(msg.ask)) {
      errors.push('invalid_ask');
    } else if (msg.ask.opts !== undefined) {
      if (!Array.isArray(msg.ask.opts) || msg.ask.opts.length > 4 || msg.ask.opts.some((o) => String(o ?? '').length > 80)) {
        errors.push('invalid_ask_opts');
      } else if (msg.ask.rec !== undefined && msg.ask.rec !== null) {
        if (!Number.isInteger(msg.ask.rec) || msg.ask.rec < 0 || msg.ask.rec >= msg.ask.opts.length) {
          errors.push('invalid_ask_rec');
        }
      }
    }
  }

  if (msg.kind === 'ask' && !clip(msg.goal, 80)) {
    missing.push('goal');
  }

  // G1: done이면 ev.length >= 1 필수
  const evList = Array.isArray(msg.ev) ? msg.ev : [];
  if (msg.ev !== undefined && !Array.isArray(msg.ev)) {
    errors.push('invalid_ev');
  }
  for (let i = 0; i < evList.length; i++) {
    const e = evList[i];
    if (!e || typeof e !== 'object' || !hasOwn(EV_TYPES, e.t)) {
      errors.push(`invalid_ev_type:${i}`);
    }
    if (e && containsSecret(e.out)) {
      return { ok: false, status: 400, error: 'secret_detected', field: `ev[${i}].out`, missing, warnings, staleRef: false, badge: 'unconfirmed', badgeKo: BADGE_KO.unconfirmed };
    }
    if (e && containsSecret(e.at)) {
      return { ok: false, status: 400, error: 'secret_detected', field: `ev[${i}].at`, missing, warnings, staleRef: false, badge: 'unconfirmed', badgeKo: BADGE_KO.unconfirmed };
    }
  }
  if (msg.kind === 'done' && evList.length < 1) {
    missing.push('ev');
  }

  // G2: unk 항상 명시(배열)
  if (!Array.isArray(msg.unk)) {
    missing.push('unk');
  }
  const unkList = Array.isArray(msg.unk) ? msg.unk : [];

  // 민감정보 필터 (목표·완료 기준·미확인·질문)
  for (const field of ['goal', 'accept']) {
    if (msg[field] && containsSecret(msg[field])) {
      return { ok: false, status: 400, error: 'secret_detected', field, missing, warnings, staleRef: false, badge: 'unconfirmed', badgeKo: BADGE_KO.unconfirmed };
    }
  }
  if (unkList.some((u) => containsSecret(u))) {
    return { ok: false, status: 400, error: 'secret_detected', field: 'unk', missing, warnings, staleRef: false, badge: 'unconfirmed', badgeKo: BADGE_KO.unconfirmed };
  }
  if (msg.ask?.q && containsSecret(msg.ask.q)) {
    return { ok: false, status: 400, error: 'secret_detected', field: 'ask.q', missing, warnings, staleRef: false, badge: 'unconfirmed', badgeKo: BADGE_KO.unconfirmed };
  }

  if (missing.length || errors.length) {
    return {
      ok: false,
      status: 400,
      error: 'invalid',
      missing,
      errors,
      warnings,
      staleRef: false,
      badge: 'unconfirmed',
      badgeKo: BADGE_KO.unconfirmed,
    };
  }

  // G3: 버전·정본 고정
  const staleRef = Boolean(msg.rv && msg.rv !== currentRv);

  // G6: 서버 실물 확인(주입된 verifyEv 사용)
  const evChecks = evList.map((e) => {
    if (typeof verifyEv === 'function') {
      try {
        const res = verifyEv(e);
        if (res === true || res?.verified === true) return { ...e, verified: true, why: res?.why || 'ok' };
        if (res?.verified === false && res?.mismatch) return { ...e, verified: false, mismatch: true, why: res.why || 'mismatch' };
      } catch {}
    }
    return { ...e, verified: false, mismatch: false, why: 'claim_only' };
  });

  const allVerified = evChecks.length > 0 && evChecks.every((e) => e.verified);
  const anyVerified = evChecks.some((e) => e.verified);
  const anyMismatch = evChecks.some((e) => e.mismatch);
  if (anyMismatch) {
    warnings.push({ code: 'ev_mismatch', msg: '서버 실물 대조 결과와 맞지 않는 근거가 있어요' });
  }

  // 배지 3등급: 모든 근거가 기계 확인되고 미확인이 없을 때만 초록(verified)
  let badge = 'unconfirmed';
  if (anyMismatch) {
    badge = 'unconfirmed';
  } else if (allVerified && unkList.length === 0) {
    badge = 'verified';
  } else if (evChecks.length > 0) {
    badge = 'claimed';
  } else {
    badge = 'unconfirmed';
  }

  // G2 추가 경고: done + unk:[] + 전부 주장만
  if (msg.kind === 'done' && unkList.length === 0 && evChecks.length > 0 && !anyVerified) {
    warnings.push({ code: 'claim_only_done', msg: '기계로 확인되지 않은 주장 근거만으로 완료 보고됐어요' });
  }
  if (msg.kind === 'done' && msg.status === 'ok' && unkList.length > 0) {
    warnings.push({ code: 'partial_unconfirmed', msg: '미확인 항목이 포함된 완료 보고예요' });
  }

  // G7: 결론 문장 속 숫자가 ev.out에 단어 경계로 없으면 경고 (날짜 제외·쉼표 정규화)
  const claim = clip(resultText || msg.goal || '', 400);
  const evText = evChecks.map((e) => String(e.out || '')).join(' ');
  if (claim && evChecks.length > 0) {
    const missingNums = extractNumbers(claim).filter((n) => !hasNumberToken(evText, n));
    if (missingNums.length) {
      warnings.push({ code: 'num_unmatched', nums: missingNums, msg: `근거에 없는 숫자(${missingNums.join(', ')})가 결론에 포함됐어요` });
    }
  }

  // G8: 결론 긍정↔근거 부정(양방향, "실패 0건·오류 없음" 예외)
  if (claim && evChecks.length > 0) {
    const claimPos = POSITIVE_RE.test(claim) && !hasMeaningfulNegative(claim);
    const claimNeg = hasMeaningfulNegative(claim);
    if (msg.kind === 'done' && (!msg.status || msg.status === 'ok') && claimPos) {
      if (evChecks.some((e) => hasMeaningfulNegative(e.out))) {
        warnings.push({ code: 'negation_mismatch', msg: '결론은 긍정인데 근거에 실패/부정 표현이 있어요' });
      }
    } else if (claimNeg && evChecks.every((e) => POSITIVE_RE.test(String(e.out || '')) && !hasMeaningfulNegative(e.out))) {
      warnings.push({ code: 'negation_mismatch', msg: '결론은 부정인데 근거는 모두 긍정이에요' });
    }
  }

  return {
    ok: true,
    status: 200,
    missing: [],
    errors: [],
    warnings,
    staleRef,
    ...(staleRef ? { latestCanon: LATEST_CANON, rulesDiff: RULES_DIFF[currentRv] || null } : {}),
    badge,
    badgeKo: BADGE_KO[badge],
    evChecks,
  };
}

/**
 * G5: 대표님 화면 표시용 사람 말 렌더러 (서버 조립)
 */
export function renderForHuman(msg, validation = null) {
  const v = validation || validateMsg(msg);
  const kindKo = MSG_KINDS[msg?.kind] || '보고';
  const statusKo = msg?.status ? (MSG_STATUSES[msg.status] || msg.status) : '';
  const bansKo = Array.isArray(msg?.ban) ? msg.ban.map((b) => BAN_FLAGS[b] || b) : [];
  const headline = clip(msg?.goal || msg?.accept || `${kindKo}${statusKo ? ` · ${statusKo}` : ''}`, 200);
  const evSummary = (v.evChecks || msg?.ev || [])
    .map((e) => `[${EV_TYPES[e.t] || e.t}] ${clip(e.at, 60)}${e.out ? `: ${clip(e.out, 80)}` : ''}${e.verified ? ' (확인됨)' : e.mismatch ? ' (불일치)' : ''}`)
    .join(' · ');
  const unkSummary = Array.isArray(msg?.unk) && msg.unk.length ? msg.unk.map((u) => clip(u, 60)).join(', ') : '';
  return {
    kindKo,
    statusKo,
    bansKo,
    badge: v.badge,
    badgeKo: v.badgeKo,
    result: headline,
    why: evSummary,
    unk: unkSummary,
    ask: msg?.ask?.q ? clip(msg.ask.q, 240) : '',
    warnings: v.warnings || [],
    staleRef: !!v.staleRef,
  };
}

/**
 * outbox 30분 중복 방지용 정규화 키 (동적 id·rv 제외)
 */
export function canonicalAskKey(msgOrText) {
  if (typeof msgOrText === 'string') {
    const t = msgOrText.trim();
    if (t.startsWith('{')) {
      try { return canonicalAskKey(JSON.parse(t)); } catch {}
    }
    return clip(t, 400);
  }
  if (!msgOrText || typeof msgOrText !== 'object') return '';
  const parts = [
    msgOrText.kind || '',
    msgOrText.re || '',
    clip(msgOrText.goal, 120),
    Array.isArray(msgOrText.do) ? msgOrText.do.map((x) => clip(x, 80)).join('|') : '',
    Array.isArray(msgOrText.ref) ? [...msgOrText.ref].sort().join('|') : '',
  ];
  return 'v1:' + parts.join('::');
}

const KEPT_QUESTIONS=200;
// 저장과 화면 복원에 같은 규칙을 쓴다. 지난 보고 19건과 최신 1건을 유지하고, 물음이 든 보고는 더 오래 남긴다.
export function reportHistory(previous) {
  if (!previous) return [];
  const {result,why,ask,at,re,badge,badgeKo,unk,warnings,msgV1,hist=[]}=previous;
  const entry={result,why,ask,at,...(re?{re}:{}),...(badge?{badge,badgeKo}:{}),
    ...(unk?{unk}:{}),...(warnings?.length?{warnings}:{}),...(msgV1?{msgV1}:{})};
  const entries=[...hist,entry];
  return entries.filter((item,index)=>index>=entries.length-19||(item.ask&&index>=entries.length-KEPT_QUESTIONS));
}

// 보고 한 건은 교체하고 만료된 세션은 null로 지운다. 같은 전송 주기 내 여러 보고는 이력까지 보낸다.
export function reportDelta(before, after) {
  const changes={};
  for (const key of Object.keys(before)) if (!hasOwn(after,key)) changes[key]=null;
  for (const [key,value] of Object.entries(after)) {
    if (before[key]===value || JSON.stringify(before[key])===JSON.stringify(value)) continue;
    const {hist,...latest}=value;
    changes[key]=JSON.stringify(hist)===JSON.stringify(reportHistory(before[key])) ? latest : value;
  }
  return changes;
}

/**
 * Phase 3: /api/live patch 병합기 (bootId 변경 또는 seq 공백 시 resync 필요 신호 반환)
 */
export function applyLivePatch(state, eventType, payload) {
  if (eventType === 'full') {
    return {
      ok: true,
      needFull: false,
      bootId: payload.bootId,
      seq: payload.seq,
      rev: { ...(payload.rev || {}) },
      data: { ...(payload.data || {}) },
    };
  }
  if (eventType === 'patch') {
    if (!state?.bootId || state.bootId !== payload.bootId || payload.seq !== (state.seq ?? -1) + 1) {
      return { ...state, needFull: true };
    }
    const nextData = { ...(state.data || {}) };
    const nextRev = { ...(state.rev || {}) };
    for (const key of Object.keys(payload.patch || {})) {
      if (!LIVE_SECTIONS.includes(key)) continue;
      if (key==='reports' && payload.reportDelta===1) {
        const reports={...nextData.reports};
        for (const [id,row] of Object.entries(payload.patch.reports)) {
          if (!/^(villager|orca):[\w-]{6,100}$/.test(id)) return {...state,needFull:true};
          if (row===null) delete reports[id];
          else reports[id]=hasOwn(row,'hist') ? row : {...row,hist:reportHistory(reports[id])};
        }
        nextData.reports=reports;
      } else nextData[key] = payload.patch[key];
      if (payload.rev && key in payload.rev) nextRev[key] = payload.rev[key];
    }
    return { ok: true, needFull: false, bootId: payload.bootId, seq: payload.seq, rev: nextRev, data: nextData };
  }
  return state;
}
