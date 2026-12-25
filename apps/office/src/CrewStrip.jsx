import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {teamSummary} from './crew-status.js';
import VillageActivity from './VillageActivity.jsx';
import {villageList} from './village-list.js';

const MOBILE_TEAMS=3;

export default function CrewStrip({model,mobile,onTalk}){
  const {rows:teams,known}=teamSummary(model);
  const shown=mobile?teams.slice(0,MOBILE_TEAMS):teams;
  const [open,setOpen]=useState(false);
  const button=useRef(null);
  const close=useCallback(()=>{
    setOpen(false);
    requestAnimationFrame(()=>button.current?.focus({preventScroll:true}));
  },[]);
  const list=useMemo(()=>villageList(model),[model]);
  const strip=useRef(null);
  const [top,setTop]=useState(null);
  useEffect(()=>{
    if(open&&strip.current)setTop(Math.round(strip.current.getBoundingClientRect().bottom+6));
  },[open]);
  return (<>
    <div ref={strip} className="crew-strip" aria-label="팀별 지금 상태" aria-live="polite">
      <div className="crew-teams"><b>팀</b>
        {shown.map(team=><span key={team.id+':'+team.parts.map(part=>part.text).join()} className="team-row"><em>{team.label}</em>
          {team.parts.map(part=><i key={part.state} className={`crew-st ${part.cls}`}>{part.text}</i>)}</span>)}
        {!teams.length&&(known?<span className="dim-note">모두 쉬는 중</span>:<i className="crew-st idle">연결 전</i>)}
        {shown.length<teams.length&&<span className="dim-note">외 {teams.length-shown.length}팀</span>}
        <button ref={button} className={`crew-va${open?' on':''}`} onClick={()=>setOpen(current=>!current)} aria-expanded={open}
          title="사람마다 받은 일·최근 보고·대화">🗺 마을 활동</button>
      </div>
    </div>
    {open&&<div className="va-wrap" style={top?{top}:undefined}><VillageActivity list={list} onClose={close} onTalk={onTalk}/></div>}
  </>);
}
