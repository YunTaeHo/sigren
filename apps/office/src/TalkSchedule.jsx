import {STAFF} from './staff.js';
import {useEffect,useState} from 'react';
const when=at=>{if(!at)return '';const d=new Date(at),n=new Date();const same=d.toDateString()===n.toDateString();return `${same?'오늘':`${d.getMonth()+1}/${d.getDate()}`} ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;};
const KIND={ask:'부탁 답 기다림',ack:'읽었는지 확인'};
export function TalkSchedule({s,names}){
  const [d,setD]=useState(null);const [open,setOpen]=useState(false);
  useEffect(()=>{let on=true;const load=()=>fetch('/api/session/schedule?key='+encodeURIComponent(s.key),{headers:{'x-sigren-read':'session-schedule'}}).then(r=>r.ok?r.json():{error:1}).then(j=>{if(on)setD(j);}).catch(()=>{if(on)setD({error:1});});
    load();const t=setInterval(load,60000);return ()=>{on=false;clearInterval(t);};},[s.key]);
  if(!d)return null;
  const ws=d.watches||[];
  if(!ws.length&&!d.error)return null;
  const nm=k=>names?.[k]||(k===STAFF?'실장':'다른 AI');
  return <div className="tsched">
    <button className="tsched-h" onClick={()=>setOpen(v=>!v)}>{open?'▾':'▸'} 👀 지켜보기 {ws.length}{d.error||d.watches===null?' · 일부 못 읽음':''}</button>
    {open&&<div className="tsched-b">
      {ws.map(w=><div key={w.id} className="tsrow"><span className="tsn">👀 {KIND[w.kind]||w.kind} · {w.asker===s.key?`${nm(w.target)}에게`:`${nm(w.asker)}가 맡김`}</span><span className="dim small">{w.text}{w.until?` · ${when(w.until)}까지`:''}</span></div>)}
      {!ws.length&&<div className="dim small">없음</div>}
    </div>}
  </div>;
}
