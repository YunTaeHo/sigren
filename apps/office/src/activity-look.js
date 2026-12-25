export const ACT_KINDS=['work','reportWait','decisionWait','blocked','idle','unknown'];
export const ACT_LOOK={
  work:         {mark:'🛠',short:'업무 진행',color:'#2f9e6b',pose:'work'},
  reportWait:   {mark:'⏳',short:'보고 대기',color:'#c77a12',pose:'stand'},
  decisionWait: {mark:'☑', short:'결정 대기',color:'#c77a12',pose:'stand'},
  blocked:      {mark:'!', short:'멈춤',     color:'#c8414f',pose:'still'},
  idle:         {mark:'☕',short:'쉬는 중',  color:'#8b8f98',pose:'rest',anim:'Sit_Floor_Idle'},
  unknown:      {mark:'?', short:'확인 안 됨',color:'#8a7a66',pose:'stand'},
};
const ID_LIKE=/(?:\b(?:villager|orca):)|\b[0-9a-f]{8}(?:-[0-9a-f]{4}){0,4}\b|\b[A-Za-z0-9_-]*\d[A-Za-z0-9_-]*[A-Za-z][A-Za-z0-9_-]{10,}\b/i;
const safe=(t,max)=>{const s=String(t||'').replace(/\s+/g,' ').trim();if(!s||ID_LIKE.test(s))return '';return s.length>max?s.slice(0,max-1)+'…':s;};
export function lookActivity(act){
  if(!act)return null;
  const kind=ACT_KINDS.includes(act.kind)?act.kind:'unknown';
  const L=ACT_LOOK[kind];
  const label=safe(act.label,16)||L.short;
  return {kind,...L,label,detail:safe(act.detail,44)};
}
export const tagText=look=>look.kind==='work'&&look.detail||look.label;
// 이름표 우선순위: 선택·가까이 > 멈춤 > 결정·보고 대기 > 새 보고 > 나머지. 숫자가 작을수록 먼저.
export function tagRank(look,{selected=false,unread=false}={}){
  if(selected)return 0;
  if(look?.kind==='blocked')return 1;
  if(look?.kind==='decisionWait'||look?.kind==='reportWait')return 2;
  if(unread)return 3;
  return 4;
}
// 한 부서에 사람이 많으면(>4) 우선순위 낮은 이름표는 작게 접는다(가까이 가거나 마우스를 올리면 펼침)
export function compactTags(list){
  const crowded=list.length>4;
  return list.map(x=>({...x,compact:crowded&&x.rank>=4}));
}
