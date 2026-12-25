import {ChatText} from './ChatText.jsx';
import {useEffect,useRef,useState} from 'react';
import {reportId,setMarks,useReportMarks} from './report-state.js';

// 모달은 대화 스크롤 영역과 분리한다. 열려 있고 실제 화면에 들어온 보고만 읽음 처리한다.
export default function TalkReports({session,rows,close,time,onReply,unavailable,children}){
  const dialog=useRef(null),sent=useRef(new Set());
  const {marks,err}=useReportMarks();
  const [failed,setFailed]=useState([]);
  const retry=failed.filter(id=>!marks?.[id]?.read);
  async function save(ids){
    if(!await setMarks(ids,{read:true}))setFailed(prev=>[...new Set([...prev,...ids])]);
  }
  useEffect(()=>{
    const el=dialog.current;el.showModal();
    return ()=>el.close();
  },[]);
  useEffect(()=>{
    const el=dialog.current;
    if(!marks||!el.open)return;
    const visible=new Set();
    const mark=()=>{
      if(document.hidden||!el.open)return;
      const ids=[...visible].flatMap(node=>JSON.parse(node.dataset.ids)).filter(id=>!marks[id]?.read&&!sent.current.has(id));
      if(!ids.length)return;
      ids.forEach(id=>sent.current.add(id));
      save(ids);
    };
    const observer=new IntersectionObserver(entries=>{
      for(const e of entries)if(e.isIntersecting&&e.intersectionRect.height>0)visible.add(e.target);else visible.delete(e.target);
      mark();
    },{root:el.querySelector('.tr-list')});
    el.querySelectorAll('[data-ids]').forEach(n=>observer.observe(n));
    document.addEventListener('visibilitychange',mark);
    return ()=>{observer.disconnect();document.removeEventListener('visibilitychange',mark);};
  },[marks,rows]);
  return <dialog ref={dialog} className="talk-reports" aria-label="이 대화의 보고" onCancel={close} onKeyDown={e=>e.stopPropagation()} onClick={e=>{e.stopPropagation();if(e.target===dialog.current)close();}}>
    <header><strong>보고 {rows.length}</strong><button type="button" autoFocus onClick={close}>닫기</button></header>
    {retry.length>0?<p role="status">읽음 저장을 확인하지 못했어요. <button type="button" onClick={()=>{setFailed([]);save(retry);}}>다시 시도</button></p>:err&&<p role="status">{err}</p>}
    <div className="tr-list">{rows.map(x=>{
      const {r}=x,id=reportId(session,r.at),later=!!marks?.[id]?.later;
      return <article key={id}><small>보고 · {time(r.at)}</small>
        <div data-ids={JSON.stringify([id])}><div style={{fontWeight:700}}><ChatText text={r.result}/></div></div>
        {x.reasons.map(reason=><ChatText key={reason} text={reason}/>)}{r.ask&&<div>대표님이 정할 것<ChatText text={r.ask}/></div>}
        {onReply&&<button type="button" className="tr-reply" disabled={unavailable} onClick={()=>onReply(r)}>{unavailable?'담당자 연결 안 됨':'이 보고로 대화'}</button>}
        <button type="button" disabled={!marks} aria-pressed={later} onClick={()=>setMarks([id],{later:!later})}>{later?'나중에 보기 끝':'나중에 보기'}</button>
      </article>;
    })}{!rows.length&&<p className="tr-none">아직 올라온 보고가 없어요.</p>}{children}</div>
  </dialog>;
}
