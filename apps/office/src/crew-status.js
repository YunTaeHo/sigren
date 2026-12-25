import {TEAMS} from '../../../shared/game-rules/teams.js';
export const CREW_STATE={
  work:{label:'진행',cls:'go'},
  wait:{label:'응답 대기',cls:'wait'},
  stuck:{label:'멈춤',cls:'stop'},
  off:{label:'연결 전',cls:'idle'},
  unk:{label:'상태 미확인',cls:'unk'},
  idle:{label:'쉬는 중',cls:'idle'},
};
// 상태값 → 짧은 이유(값 자체가 뜻을 말하는 것만). 나머지는 이유 없이 상태만.
const STUCK_WHY={blocked:'막힘',error:'오류',errored:'오류',failed:'오류',aborted:'중단됨',interrupted:'중단됨'};
const WAIT_WHY={awaiting_approval:'승인 대기',waiting_for_approval:'승인 대기',paused:'일시정지',suspended:'일시정지'};
const RUN=new Set(['running','working','busy','active']);
const WAIT=new Set(['waiting','queued','pending','ready','paused','suspended','awaiting_approval','waiting_for_approval']);
const IDLE=new Set(['idle','done','completed','finished','success','stopped','cancelled','canceled']);

export function crewState(s){
  if(s?.unconnected)return {state:'off',why:''};
  const st=String(s?.status||'').toLowerCase();
  // 세션 목록에 없어 화면이 대신 만든 자리(group 없음·synth)는 근거가 없다 → 상태 미확인(쉬는 중으로 단정 안 함)
  if(!s||s.synth||!s.group)return {state:'unk',why:''};
  if(s.group==='running'||RUN.has(st))return {state:'work',why:''};
  // 지난 일(최근 목록) 또는 끝난 상태값만 쉬는 중
  if(s.group==='recent'||IDLE.has(st))return {state:'idle',why:''};
  if(WAIT.has(st))return {state:'wait',why:WAIT_WHY[st]||''};
  if(STUCK_WHY[st])return {state:'stuck',why:STUCK_WHY[st]};
  // 모르는 상태값(unknown·새 값 등): 멈췄다고 단정하지 않는다
  return {state:'unk',why:''};
}

const ORDER=['stuck','wait','unk','work','off'];
export function teamRows(model){return teamSummary(model).rows;}
export function teamSummary(model){
  const label=Object.fromEntries(TEAMS.map(t=>[t.id,t.label]));
  const by=new Map();let known=0;
  for(const s of model?.sessions||[]){
    if(!s.team||s.team==='archive'||s.team==='sigren'||!label[s.team])continue;
    const {state,why}=crewState(s);if(state!=='unk')known++;
    if(state==='idle')continue;
    const t=by.get(s.team)||{id:s.team,label:label[s.team],n:{},why:{}};
    t.n[state]=(t.n[state]||0)+1;
    const w=(t.why[state]||={});if(why)w[why]=(w[why]||0)+1;
    by.set(s.team,t);
  }
  const rows=[...by.values()].map(t=>{
    const parts=ORDER.filter(k=>t.n[k]).map(k=>{
      const w=Object.entries(t.why[k]||{}).sort(([a],[b])=>a.localeCompare(b,'ko'));
      const note=w.length===1&&w[0][1]===t.n[k]?` · ${w[0][0]}`:w.length?' · '+w.map(([r,c])=>`${r} ${c}`).join(', '):'';
      return {state:k,cls:CREW_STATE[k].cls,text:`${CREW_STATE[k].label} ${t.n[k]}${note}`};});
    return {id:t.id,label:t.label,parts,rank:ORDER.findIndex(k=>t.n[k])};
  });
  return {rows:rows.sort((a,b)=>a.rank-b.rank||a.label.localeCompare(b.label,'ko')),known:known>0};
}
