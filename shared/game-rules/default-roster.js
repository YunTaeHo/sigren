export const DEFAULT_STAFF_SEAT_KEY='seat:staff-head';

export const DEFAULT_ROSTER=Object.freeze([
  {
    seatId:'staff-head',
    seatKey:'seat:staff-head',
    team:'staff',
    label:'실장',
    roleTitle:'[Staff][실장] 실장',
    head:true,
    isStaffHead:true,
    why:'할 일 정리·우선순위·팀장 연결·묶음 보고',
  },
  {
    seatId:'staff-aipm',
    seatKey:'seat:staff-aipm',
    team:'staff',
    label:'AI PM',
    roleTitle:'[Staff][PM] AI PM',
    head:false,
    why:'오늘의 우선순위·멈춘 일 찾기·일정 점검',
  },
  {
    seatId:'research-head',
    seatKey:'seat:research-head',
    team:'research',
    label:'리서치 팀장',
    roleTitle:'[리서치][팀장] 리서치 팀장',
    head:true,
    why:'자료 조사·기술 검토·비교 정리',
  },
  {
    seatId:'plan-head',
    seatKey:'seat:plan-head',
    team:'plan',
    label:'기획·지표 팀장',
    roleTitle:'[기획][팀장] 기획·지표 팀장',
    head:true,
    why:'기획 초안·목표 지표·실험 설계',
  },
  {
    seatId:'dev-head',
    seatKey:'seat:dev-head',
    team:'dev',
    label:'개발 팀장',
    roleTitle:'[개발][팀장] 개발 팀장',
    head:true,
    why:'설계·구현·코드 점검',
  },
  {
    seatId:'qa-head',
    seatKey:'seat:qa-head',
    team:'qa',
    label:'검증 팀장(QA)',
    roleTitle:'[검증][팀장] 검증 팀장(QA)',
    head:true,
    why:'재현 확인·품질 검수·회귀 확인',
  },
  {
    seatId:'cs-head',
    seatKey:'seat:cs-head',
    team:'cs',
    label:'문의 팀장',
    roleTitle:'[문의][팀장] 문의 팀장',
    head:true,
    why:'문의 분류·답변 초안 작성',
  },
  {
    seatId:'safety-head',
    seatKey:'seat:safety-head',
    team:'safety',
    label:'안전 팀장',
    roleTitle:'[안전][팀장] 안전 팀장',
    head:true,
    why:'신고·안전 점검·주의 사항 정리',
  },
  {
    seatId:'review-head',
    seatKey:'seat:review-head',
    team:'review',
    label:'리뷰 팀장',
    roleTitle:'[리뷰][팀장] 리뷰 팀장',
    head:true,
    why:'결과물 검수·피드백 정리',
  },
  {
    seatId:'pay-head',
    seatKey:'seat:pay-head',
    team:'pay',
    label:'살림 팀장',
    roleTitle:'[살림][팀장] 살림 팀장',
    head:true,
    why:'비용과 살림 정리',
  },
  {
    seatId:'sigren-pm',
    seatKey:'seat:sigren-pm',
    team:'sigren',
    label:'시그렌 PM',
    roleTitle:'[시그렌][PM] 시그렌 PM',
    head:true,
    sigrenRole:'pm',
    why:'마을 화면·기능 일 나누기',
  },
  {
    seatId:'sigren-dev',
    seatKey:'seat:sigren-dev',
    team:'sigren',
    label:'시그렌 개발',
    roleTitle:'[시그렌][개발] 시그렌 개발',
    head:false,
    sigrenRole:'dev',
    why:'마을 기능 구현·오류 수정',
  },
  {
    seatId:'sigren-ui',
    seatKey:'seat:sigren-ui',
    team:'sigren',
    label:'화면 설계',
    roleTitle:'[시그렌][설계] 화면 설계',
    head:false,
    sigrenRole:'ux',
    why:'화면 흐름·안내 문구 다듬기',
  },
  {
    seatId:'sigren-art',
    seatKey:'seat:sigren-art',
    team:'sigren',
    label:'3D 모델러',
    roleTitle:'[시그렌][아트] 3D 모델러',
    head:false,
    sigrenRole:'art',
    why:'건물·소품·마을 꾸미기',
  },
]);

const OPEN_SEATS=new Set(['staff-head','research-head','dev-head','qa-head','review-head']);
export const OPEN_ROSTER=Object.freeze(DEFAULT_ROSTER.filter(entry=>OPEN_SEATS.has(entry.seatId)));
export const OPEN_TEAMS=new Set(OPEN_ROSTER.map(entry=>entry.team));
export const isOpenSeat=entry=>OPEN_SEATS.has(entry.seatId);

export const UNCONNECTED_LABEL='말을 걸면 연결돼요';

export function rosterHeadForTeam(teamId){
  return DEFAULT_ROSTER.find(entry=>entry.team===teamId&&entry.head)||null;
}

export function rosterBySeatId(seatId){
  return DEFAULT_ROSTER.find(entry=>entry.seatId===seatId||entry.seatKey===seatId)||null;
}

export function sessionIdForSeat(teamHeads,entry){
  if(!teamHeads||!entry)return '';
  if(entry.head&&typeof teamHeads[entry.team]==='string'&&teamHeads[entry.team].trim()){
    return teamHeads[entry.team].trim();
  }
  if(typeof teamHeads[entry.seatId]==='string'&&teamHeads[entry.seatId].trim()){
    return teamHeads[entry.seatId].trim();
  }
  return '';
}
