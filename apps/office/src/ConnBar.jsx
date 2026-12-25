import {useEffect,useRef,useState,useSyncExternalStore} from 'react';
import {subscribeNet,netState,clearNotice} from './net.js';
const snap=()=>{const s=netState();return `${s.live}|${s.online}|${s.sending}|${s.last?.at||0}`;};
export default function ConnBar(){
  useSyncExternalStore(subscribeNet,snap,snap);
  const s=netState();
  const down=s.online===false||s.live!=='live';
  const [late,setLate]=useState(false);const [back,setBack]=useState(false);const was=useRef(false);
  useEffect(()=>{if(down){const t=setTimeout(()=>{setLate(true);was.current=true;},3000);return ()=>clearTimeout(t);}setLate(false);if(was.current){was.current=false;setBack(true);const t=setTimeout(()=>setBack(false),3000);return ()=>clearTimeout(t);}},[down]);
  const n=s.last;const showDown=down&&late;
  if(!showDown&&!n&&!back&&!s.sending)return null;
  const reconnect=()=>window.dispatchEvent(new Event('sigren-reconnect'));
  return <div className={`connbar ${showDown?'down':''} ${n?.kind||''}`} role="status" aria-live="polite">
    {showDown?<span>{s.online===false?'📵 인터넷이 끊겼어요 · 돌아오면 자동으로 다시 연결해요':'🔌 맥과 연결이 끊겼어요 · 다시 연결하는 중(맥이 켜져 있는지 확인해 주세요)'}{s.online!==false&&<button className="btn small" onClick={reconnect}>다시 연결</button>}</span>
      :back?<span>✅ 다시 연결됐어요</span>
      :s.sending?<span>⏳ 보내는 중…</span>:null}
    {n&&<span className="cb-note">⚠️ {n.text}<button className="btn small ghost" aria-label="안내 닫기" onClick={clearNotice}>닫기</button></span>}
  </div>;
}
