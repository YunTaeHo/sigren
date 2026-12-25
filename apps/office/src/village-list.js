import {TEAMS} from '../../../shared/game-rules/teams.js';
import {humanName,humanText} from './doing.js';
import {lookActivity} from './activity-look.js';
import {activityFor} from './village-activity.js';
const cut=(t,n)=>t.length>n?t.slice(0,n-1)+'…':t;
export function cleanAsk(t){
  let s=String(t||'').split('\n').find(x=>x.trim())||'';
  for(let i=0;i<4&&/^\s*\[[^\]]{0,60}\]/.test(s);i++)s=s.replace(/^\s*\[[^\]]{0,60}\]\s*/,'');
  s=humanText(s.split(/(?<=[.!?。])\s/)[0]).replace(/[.。]$/,'');
  return s;
}
export function jobOf(key,model,max=60){
  const ob=(model?.outbox?.[key]||[]).filter(x=>x&&x.state!=='failed'&&!/^\s*\[시그렌 지켜보기/.test(String(x.text||'')));
  const a=ob.reduce((m,x)=>!m||(x.at||0)>=(m.at||0)?x:m,null);
  const R=model?.reports?.[key];
  const rep=R?{text:cut(humanText(String(R.result||'').replace(/\[(부탁|약속) [^\]]+\]\s*/g,'')),max),at:R.at||0}:null;
  if(!a&&!rep)return null;
  let ask=null;
  if(a){const fm=/^\s*\[부탁 · ([^\]]+?)에게서\]/.exec(String(a.text||''));
    const from=a.source==='human'?'대표님':fm?(humanName({key:fm[1],name:model?.names?.[fm[1]]},'')||'다른 AI'):'';
    const text=cleanAsk(a.text);
    if(text)ask={text:cut(text,max),full:String(a.text||'').slice(0,400),from,at:a.at||0,reported:!!rep&&rep.at>=(a.at||0)};}
  return {ask,rep};
}
export const SECTIONS=[
  {id:'blocked',title:'멈춤',kinds:['blocked']},
  {id:'reply',title:'답변 대기',kinds:['reportWait']},
  {id:'busy',title:'진행',kinds:['work']},
  {id:'unknown',title:'확인 안 됨',kinds:['unknown']},
  {id:'idle',title:'쉬는 중',kinds:['idle']},
];
const TEAM_LABEL=Object.fromEntries(TEAMS.map(t=>[t.id,t.label]));
export function villageList(model){
  const seen=new Set();const people=[];const names={};
  for(const s of model?.sessions||[]){
    if(!s.key||seen.has(s.key)||s.team==='archive')continue;seen.add(s.key);
    let look=null;try{look=lookActivity(activityFor(s));}catch{}
    if(!look)continue;
    let who=humanName(s,'이름 없는 AI').slice(0,16);names[who]=(names[who]||0)+1;if(names[who]>1)who=`${who} ${names[who]}`;
    people.push({key:s.key,who,team:s.team,teamLabel:TEAM_LABEL[s.team]||'마을',look,job:jobOf(s.key,model)});
  }
  const sections=SECTIONS.map(sec=>({...sec,people:people.filter(p=>sec.kinds.includes(p.look.kind))})).filter(x=>x.people.length);
  return {people,sections};
}
