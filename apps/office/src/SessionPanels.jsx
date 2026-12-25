import {failureText} from './onboarding-text.js';
import {jobOf} from '../../../shared/game-rules/teams.js';
import {useState} from 'react';
import {ago,STATUS} from './model.js';
import {plainName} from './person-text.js';
import {TEAM_LABEL} from './labels.js';
import {TalkKit} from './TalkKit.jsx';

const inTeamOrder=(sessions,team)=>sessions.filter(session=>session.team===team)
  .sort((left,right)=>Number(!!right.head)-Number(!!left.head));

function rosterStatus(session){
  if(session.unconnected)return '말을 걸면 연결돼요';
  if(session.unread)return '💬 새 보고';
  if(session.zone==='work')return session.doing?`일하는 중 · ${String(session.doing).slice(0,40)}`:'일하는 중';
  return session.zone==='alert'?'멈춤':'쉬는 중';
}

export function TeamRoster({model,onMember}){
  const live=model.sessions.filter(session=>session.zone!=='archive');
  const groups=Object.entries(TEAM_LABEL).map(([id,label])=>[id,label,inTeamOrder(live,id)]).filter(([,,members])=>members.length);
  return (<aside className="roster">
    <div className="rs-head">
      <button className="x drawer-x" onClick={()=>window.dispatchEvent(new Event('sigren-close-drawer'))} title="닫기 (Esc)" aria-label="팀 목록 닫기">✕</button>
      <h2>팀</h2><p>부서별로 모았어요. 👑는 부서 팀장이에요. 눌러서 말을 걸 수 있어요.</p>
    </div>
    {groups.map(([id,label,members])=><section key={id}><h3>{label}</h3>
      {members.map(session=><button key={session.key} className={`rs-row ${session.head?'head':''}`} onClick={()=>onMember(session)}>
        <span className={`dot z-${session.zone}`}/>
        <span className="nm">{session.head?'👑 ':''}{plainName(session.name)}{jobOf(session)&&<small className="job">{jobOf(session)}</small>}</span>
        <span className="st">{rosterStatus(session)}</span>
      </button>)}
    </section>)}
    <p className="pg-help">마을에서는 WASD로 걷고, 사람 앞에서 E를 누르면 말을 걸 수 있어요.</p>
  </aside>);
}

function useConnect(session,onConnectResident){
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const connect=async()=>{
    if(!onConnectResident||busy)return;
    setBusy(true);
    setError('');
    const result=await onConnectResident(session);
    setBusy(false);
    if(result?.error)setError(failureText(result.error));
  };
  return {busy,error,connect};
}

function ConnectCard({session,title,note,onConnectResident}){
  const {busy,error,connect}=useConnect(session,onConnectResident);
  return (<div className="card small" style={{margin:'12px'}}>
    <b>{title}</b>
    {session.headWhy&&<p className="dim">{session.headWhy}</p>}
    <p className="dim">{note}보내기·삭제·결제·공개는 실행하기 전에 항상 먼저 물어봅니다.</p>
    <button className="btn primary" disabled={busy} onClick={connect}>{busy?'연결 중…':`${plainName(session.name)} 연결하기`}</button>
    {error&&<p className="warn">{error}</p>}
  </div>);
}

const memberStatus=session=>session.unconnected?'말을 걸면 연결돼요':
  session.zone==='work'?'지금 일하는 중':session.zone==='alert'?'오류로 멈춤':'쉬는 중';

export function MemberPanel({s,now,onClose,onConnectResident}){
  return (<aside className="panel member">
    <div className="panel-head">
      <div>
        <div className="dim">{s.unconnected?'연결 전':'마을 AI'}</div><h2>{s.head?'👑 ':''}{plainName(s.name)}</h2>
        <div className="dim small">{memberStatus(s)}{!s.unconnected&&` · 마지막 소식 ${ago(s.updatedAt,now)}`}</div>
      </div>
      <button className="x" onClick={onClose} aria-label="담당자 대화 닫기">✕</button>
    </div>
    {s.unconnected
      ?<ConnectCard session={s} title="말을 걸면 연결돼요" note="" onConnectResident={onConnectResident}/>
      :<TalkKit key={s.key} s={s}/>}
  </aside>);
}

export function SessionPanel({s,replyTo,now,onClose,la,onConnectResident}){
  const team=TEAM_LABEL[s.team]||'';
  if(s.unconnected){
    return (<aside className="panel">
      <div className="panel-head">
        <div><div className="dim">{team} · 연결 전</div><h2>{s.head?'👑 ':''}{plainName(s.name)}</h2><div className="dim">말을 걸면 연결돼요</div></div>
        <button className="x" onClick={onClose} aria-label="세션 상세 닫기">✕</button>
      </div>
      <ConnectCard session={s} title={plainName(s.name)} note="이 마을에서 만든 대화만 다루며, 다른 대화 목록은 보지 않습니다. " onConnectResident={onConnectResident}/>
    </aside>);
  }
  if(la){
    return (<div className="la-wrap" onClick={event=>event.stopPropagation()}>
      <div className="la-bar top"/>
      <div className="la">
        <div className="la-name"><b>{plainName(s.name)}</b><span>{team} AI</span><button className="la-x" onClick={onClose}>대화 종료 <kbd>Esc</kbd></button></div>
        <div className="la-body">
          <TalkKit key={s.key} s={s} replyTo={replyTo}><p className="dim">답이나 시킬 일을 아래에 적어 주세요.</p></TalkKit>
        </div>
      </div>
    </div>);
  }
  return (<aside className="panel">
    <div className="panel-head">
      <div><div className="dim">{team} AI</div><h2>{s.name}</h2><div className="dim">{STATUS[s.zone]?.label} · 마지막 소식 {ago(s.updatedAt,now)}</div></div>
      <button className="x" onClick={onClose} aria-label="세션 상세 닫기">✕</button>
    </div>
    <TalkKit key={s.key} s={s}/>
  </aside>);
}
