import {useFixedWorkers,setFixedWorkers} from './worker-seats.js';
import {composing} from './right-panels.js';
import {useLayoutEffect,useEffect,useRef,useState} from 'react';
import {useFrame} from '@react-three/fiber';
import {useNow} from './live.js';
import {doingLine,humanName} from './doing.js';
import {bindAsk} from './ask.js';
import {useTalkLook,setTalkLook} from './talk-look.js';

export function FpsProbe({target}){
  const acc=useRef({n:0,t:0});
  useFrame((_,dt)=>{const a=acc.current;a.n++;a.t+=dt;if(a.t>=0.5){if(target.current)target.current.textContent=Math.round(a.n/a.t)+' FPS';a.n=0;a.t=0;}});
  return null;
}
export function SettingsPanel({fullChat,setFullChat,onClose,onShutdown,onGuide,onConnection}){
  const fixed=useFixedWorkers();
  const look=useTalkLook();
  return (<div className="settings-pop" onClick={e=>e.stopPropagation()}>
    <div className="sp-h"><b>⚙ 설정</b><button className="x" onClick={onClose} aria-label="설정 닫기">✕</button></div>
    <label className="sp-row"><input type="checkbox" checked={fullChat} onChange={e=>setFullChat(e.target.checked)}/> 대화창 전체 화면<small>사람을 누르거나 팀에서 대화할 때 화면을 가득 채워요</small></label>
    <label className="sp-row"><input type="checkbox" checked={look==='simple'} onChange={e=>setTalkLook(e.target.checked?'simple':'detail')}/> 대화창 간단 보기<small>질문과 답 위주로 보여요. 끄면 보고 표시·업무 기록·버튼이 모두 나오는 기존 상세 보기예요</small></label>
    <label className="sp-row">
      <input type="checkbox" checked={fixed} onChange={event=>setFixedWorkers(event.target.checked)}/> 캐릭터 자리 고정
      <small>작업이 바뀌어도 팀 앞 자리를 유지해요. 끄면 업무 상태에 따라 정렬해요.</small>
    </label>
    <div className="sp-row"><span>🎮 조작법</span><small>WASD·방향키 이동(Shift 달리기) · 땅 클릭 = 그 자리로 · E = 가까운 대상과 대화 · Esc = 닫기</small></div>
    {onGuide&&<button className="sp-row btnrow" onClick={onGuide}>
      🧭 처음 안내 다시 보기<small>남은 단계부터 이어서 할 수 있어요</small>
    </button>}
    {onConnection&&<button className="sp-row btnrow" onClick={onConnection}>
      🔌 AI 연결 확인<small>Claude Code가 깔려 있고 로그인돼 있는지 봐요</small>
    </button>}
    <a className="sp-row btnrow" href={`${import.meta.env.BASE_URL}THIRD_PARTY_NOTICES.txt`} target="_blank" rel="noreferrer">
      📜 쓰인 공개 소프트웨어<small>만든 사람과 허락 원문을 볼 수 있어요</small>
    </a>
    {onShutdown&&<button className="sp-row btnrow" onClick={onShutdown}>⏻ 마을 끄기<small>서버를 안전하게 끕니다. 저장한 이름과 대화는 그대로 남아요</small></button>}
  </div>);
}
const CORNER_ROWS=6;

function workingRows(sessions){
  return sessions.filter(session=>session.zone==='work').slice(0,CORNER_ROWS).map(session=>({
    key:session.key,
    who:humanName(session,'작업 중인 AI').slice(0,18),
    what:doingLine(session,34),
  }));
}

export function Corner({model}){
  const rows=workingRows(model.sessions);
  if(!rows.length)return null;
  return (<div className="corner">
    <div className="working">
      <div className="w-h">🔨 지금 일하는 중 {rows.length}</div>
      {rows.map(row=><div key={row.key} className="w-row"><b>{row.who}</b>{row.what&&<span>{row.what}</span>}</div>)}
    </div>
  </div>);
}

export function DayWindow({title,paused,onClose,children}){
  const ref=useRef(null),resume=useRef(null);
  useLayoutEffect(()=>{
    if(paused)return;
    const el=ref.current;
    el.showModal();
    if(el.contains(resume.current))resume.current.focus({preventScroll:true});
    return ()=>{
      resume.current=el.contains(document.activeElement)?document.activeElement:null;
      el.close();
    };
  },[paused]);
  return <dialog ref={ref} aria-label={title} className="day-window"
    onCancel={e=>{e.preventDefault();onClose();}}
    onKeyDown={e=>{
      e.stopPropagation();
      if(e.key==='Escape'){e.preventDefault();if(!e.repeat&&!composing(e))onClose();}
    }}
    onClick={e=>{if(e.target!==ref.current)return;
      const r=e.currentTarget.getBoundingClientRect();
      if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)onClose();
    }}>{children}</dialog>;
}
export function ConfirmHost(){
  const [q,setQ]=useState(null);
  useEffect(()=>bindAsk(setQ),[]);
  const done=confirmed=>{q?.res(confirmed);setQ(null);};
  useEffect(()=>{if(!q)return;const k=e=>{if(composing(e)||e.repeat)return;if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();done(false);}else if(e.key==='Enter'){e.preventDefault();e.stopPropagation();done(true);}};window.addEventListener('keydown',k,true);return ()=>window.removeEventListener('keydown',k,true);});
  if(!q)return null;
  return <div className="askc-back" onClick={e=>{if(e.target===e.currentTarget)done(false);}}>
    <div className="askc" role="dialog" aria-modal="true"><div className="askc-t">{q.text}</div>
      <div className="askc-b"><button className="btn" onClick={()=>done(false)}>취소</button><button className="btn primary" autoFocus onClick={()=>done(true)}>확인</button></div></div></div>;
}

export function LiveBadge({conn,lastAt}){
  const now=useNow(1000);
  const stale=now-lastAt>10000;
  return <span className={`live ${conn==='live'&&!stale?'on':'off'}`}>{conn==='live'&&!stale?'실시간':'다시 연결 중'}</span>;
}
