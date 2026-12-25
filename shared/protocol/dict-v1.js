import {DEFAULT_OWNER_CALL} from '../owner-config.js';

export const MSG_VERSION=1;
export const RULES_VER='r2';

export const RULES_CORE=
  `핵심 금지: 보내기·삭제·결제·공개·외부 발송(고객 답변·공지·메신저)·돈 드는 일은 실행 전 ${DEFAULT_OWNER_CALL} 승인 필수. `+
  `질문 창(ask_user_question 등 팝업) 금지 — 물을 건 시그렌 보고 ask 칸에 적고 차례를 끝낸다. `+
  '비밀값·토큰 출력 금지. 모르면 「확인 안 됨」으로 적고 단정 금지.';

export const RULES_REF=
  `근거로 답이 정해지는 질문은 스스로 정리하고 보고만 한다. ${DEFAULT_OWNER_CALL}께는 돈·보내기·삭제·공개·방향처럼 사람만 정할 수 있는 것만 올린다. `+
  '보고 칸은 결론 200자·근거 400자·물을 것 240자까지.';

export const RULES_DIFF={
  r2:'개인용 마을 구성과 기본 규칙 반영.',
  r1:'핵심 금지 규칙 매회 포함.',
};

export const LATEST_CANON='보고 읽음 정본은 report-marks.';

export const MSG_KINDS=Object.freeze({
  ask:'부탁',
  ack:'받음',
  prog:'진행',
  done:'완료',
  block:'막힘',
  dec:'결정 필요',
});

export const MSG_STATUSES=Object.freeze({
  ok:'정상 완료',
  fail:'실패',
  partial:'일부 완료',
  wait:'대기',
});

export const BAN_FLAGS=Object.freeze({
  prodW:'운영 쓰기 금지',
  merge:'머지 금지',
  deploy:'배포·공개 금지',
  push:'승인 전 전송 금지',
  extSend:'외부 발송·메신저·고객 연락 금지',
  pay:'결제·환불·비용 금지',
  secret:'비밀값·토큰 출력 금지',
});

export const EV_TYPES=Object.freeze({
  file:'파일:줄',
  cmd:'명령·테스트',
  api:'API 응답',
  db:'읽기 전용 조회',
  pr:'변경 상태',
  ui:'화면 확인',
});

export const BADGE_KO=Object.freeze({
  verified:'기계 확인됨',
  claimed:'근거 주장만',
  unconfirmed:'미확인',
});

export const LIVE_SECTIONS=Object.freeze([
  'reports',
  'outbox',
  'work',
]);

export const SECRET_PATTERNS=Object.freeze([
  /\b(?:sk|pk|xoxb|xoxp|xoxa|ghp|gho|github_pat|AIza)[A-Za-z0-9_-]{12,}\b/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /postgres(?:ql)?:\/\/[^\s:@]+:[^\s@]+@/i,
  /\bBearer\s+[A-Za-z0-9._-]{20,}\b/i,
]);
