import {useEffect,useMemo,useRef,useState} from 'react';
import {DIST,PLAZA,isShownDistrict} from './World.jsx';
import {TEAMS} from '../../../shared/game-rules/teams.js';
export const gotoPerson=key=>window.dispatchEvent(new CustomEvent('sigren:goto',{detail:{key}}));
const COLOR=Object.fromEntries(TEAMS.map(t=>[t.id,t.color]));
const SHORT={staff:'실장실',dev:'개발',qa:'검증',research:'리서치',plan:'기획',cs:'문의',safety:'안전',review:'리뷰',pay:'살림',sigren:'시그렌',misc:'새 부지'};
const W=300,H=200,X=x=>(x+52)/104*W,Z=z=>(z+36)/72*H;
function MiniMap({list,team,onTeam}){
  const byTeam={};for(const p of list.people)(byTeam[p.team]||=[]).push(p);
  const shown=Object.entries(DIST).filter(([id])=>isShownDistrict(id,byTeam[id]));
  return (<svg className="va-map" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="마을 지도: 팀 장소와 사람 상태">
    <rect width={W} height={H} rx="10" fill="#cfe0a8"/>
    {shown.map(([id,d])=><line key={id} x1={X(PLAZA.castle[0])} y1={Z(PLAZA.castle[2])} x2={X(d.pos[0])} y2={Z(d.pos[2])} stroke="#b89566" strokeWidth="4" strokeLinecap="round" opacity=".7"/>)}
    <circle cx={X(PLAZA.castle[0])} cy={Z(PLAZA.castle[2])} r="9" fill="#6b7a90"/><text x={X(PLAZA.castle[0])} y={Z(PLAZA.castle[2])+3.5} textAnchor="middle" fontSize="9" fill="#fff">👑</text>
    {shown.map(([id,d])=>{const ps=byTeam[id]||[];const on=team===id;const cx=X(d.pos[0]),cy=Z(d.pos[2]);
      return (<g key={id} className="va-dist" onClick={()=>onTeam(on?null:id)} style={{cursor:'pointer'}}>
        <circle cx={cx} cy={cy} r={on?17:14} fill={COLOR[id]||'#9aa'} opacity={on?.55:.32} stroke={on?'#5a3d1e':'none'} strokeWidth="1.5"/>
        <text x={cx} y={cy-16} textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#3b2a1a">{SHORT[id]||id}</text>
        {ps.slice(0,8).map((p,i)=>{const a=i/Math.max(1,Math.min(ps.length,8))*Math.PI*2;const r=ps.length>1?7:0;
          return <circle key={p.key} cx={cx+Math.cos(a)*r} cy={cy+Math.sin(a)*r} r="3.6" fill={p.look.color} stroke="#fff" strokeWidth=".8"><title>{p.who} · {p.look.label}</title></circle>;})}
      </g>);})}
  </svg>);
}
const hm=t=>t?new Date(t).toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit',hour12:false}):'';
export default function VillageActivity({list,onClose,onTalk}){
  const box=useRef(null);
  useEffect(()=>{box.current?.querySelector('button')?.focus({preventScroll:true});},[]);
  const [team,setTeam]=useState(null);
  const [showIdle,setShowIdle]=useState(false);
  useEffect(()=>{const k=e=>{if(e.key==='Escape'){e.stopPropagation();onClose();}};window.addEventListener('keydown',k,true);return ()=>window.removeEventListener('keydown',k,true);},[onClose]);
  const sections=useMemo(()=>list.sections.map(s=>({...s,people:team?s.people.filter(p=>p.team===team):s.people})).filter(s=>s.people.length),[list,team]);
  const teams=TEAMS.filter(t=>list.people.some(p=>p.team===t.id));
  return (<div ref={box} className="va-panel" role="dialog" aria-label="마을 활동" onClick={e=>e.stopPropagation()} onPointerDown={e=>e.stopPropagation()}>
    <div className="va-h"><b>🗺 마을 활동</b><button className="va-x" onClick={onClose} aria-label="닫기">✕</button></div>
    <MiniMap list={list} team={team} onTeam={setTeam}/>
    <div className="va-teams"><button className={!team?'on':''} onClick={()=>setTeam(null)}>전체</button>{teams.map(t=><button key={t.id} className={team===t.id?'on':''} onClick={()=>setTeam(t.id)}>{t.label}</button>)}</div>
    {!sections.length&&<p className="va-empty">보여 줄 사람이 없어요.</p>}
    {sections.map(sec=>sec.id==='idle'&&!showIdle
      ?<button key={sec.id} className="va-more" onClick={()=>setShowIdle(true)}>☕ 쉬는 중 {sec.people.length}명 보기</button>
      :<div key={sec.id} className={`va-sec s-${sec.id}`}>
        <div className="va-sh">{sec.title} <em>{sec.people.length}</em></div>
        {sec.people.map(p=><div key={p.key} className="va-row">
          <span className="va-mark" style={{background:p.look.color}}>{p.look.mark}</span>
          <div className="va-txt"><b>{p.who}</b><small>{p.teamLabel} · {p.look.label}{p.look.detail?` · ${p.look.detail}`:''}</small>
            {p.job?.ask&&<small className="va-job" title={p.job.ask.full}>📥 {hm(p.job.ask.at)}{p.job.ask.from?` ${p.job.ask.from}`:''} · {p.job.ask.text} <i className={p.job.ask.reported?'ok':''}>{p.job.ask.reported?'보고함':'보고 전'}</i></small>}
            {p.job?.rep&&<small className="va-job rep" title={p.job.rep.text}>📤 {hm(p.job.rep.at)} 보고 · {p.job.rep.text}</small>}
          </div>
          <span className="va-acts">
            {onTalk&&<button className="va-go talk" onClick={()=>{onClose();setTimeout(()=>onTalk(p.key),0);}} aria-label={`${p.who}와 대화`}>💬 대화</button>}
            <button className="va-go" onClick={()=>{gotoPerson(p.key);onClose();}}>찾아가기</button>
          </span>
        </div>)}
      </div>)}
  </div>);
}
