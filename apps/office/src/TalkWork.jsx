import {ChatText} from './ChatText.jsx';
import {useCallback,useEffect,useRef,useState} from 'react';
import {usePageVisible,sessionWork,orderNowAction,cancelOrderAction} from './live.js';
import {elapsed,workHead,holdNote} from './talk-work.js';
import './talk-now.css';

// 열린 대화 하나만 읽는다. 숨긴 탭에서는 쉬고, 일하는 동안만 자주 확인한다.
export function useTalkWork(key,working){
  const visible=usePageVisible();
  const [work,setWork]=useState(null);
  const hint=useRef(working);hint.current=working;
  const poke=useRef(()=>{});
  useEffect(()=>{
    if(!key||!visible)return;
    let timer,stopped=false,seq=0;
    const read=async()=>{
      clearTimeout(timer);
      const mine=++seq,data=await sessionWork(key);
      if(stopped||mine!==seq)return;
      setWork(data);
      timer=setTimeout(read,data.running||hint.current?1500:5000);
    };
    poke.current=read;read();
    return ()=>{stopped=true;clearTimeout(timer);poke.current=()=>{};};
  },[key,visible,working]);
  return [work,useCallback(()=>poke.current(),[])];
}

const MARK={done:'✓',running:'●',failed:'!',pending:'○'};
const STATE={done:'끝남',running:'하는 중',failed:'오류로 끝남',pending:'남음'};
function Rows({rows}){
  return <ol className="now-rows">{rows.map(x=><li key={x.id} className={x.state}>
    <span className="now-mark" role="img" aria-label={STATE[x.state]}>{MARK[x.state]}</span>
    <span>{x.title}</span>{x.ms>=1000&&<small>{elapsed(x.ms)}</small>}
  </li>)}</ol>;
}

export function TalkNow({session,work}){
  if(!work?.running)return null;
  const head=workHead(work);
  return <section className="talk-now" aria-label="지금 하는 작업">
    <details>
      <summary><span className="now-dot" aria-hidden="true"/><b>{head.title}</b>
        <span className="now-meta">{head.count&&<span>{head.count}</span>}<span>{elapsed(Date.now()-work.startedAt)}</span></span></summary>
      <div className="now-body">
        {work.plan.length>0&&<><h4>할 일</h4><Rows rows={work.plan}/></>}
        {work.steps.length>0&&<><h4>최근 단계 · 모두 {work.total}개</h4><Rows rows={work.steps}/></>}
        <p>급하면 「지금 보내기」로 멈춰 달라고 말해 주세요.</p>
      </div>
    </details>
  </section>;
}

export function TalkHeld({rows,running,unknown,onEdit,onDone}){
  const [busy,setBusy]=useState('');const [note,setNote]=useState('');
  const act=async(row,kind)=>{
    setBusy(row.id);setNote('');
    const o=await (kind==='now'?orderNowAction(row.id):cancelOrderAction(row.id));
    setBusy('');
    if(!o.ok){setNote(holdNote(o.error));onDone();return;}
    if(kind==='edit')onEdit(o.text);
    onDone(row.id,kind);
  };
  if(!rows.length&&!note)return null;
  return <section className="talk-held" aria-label="순서 대기">
    {rows.length>0&&<h4>순서 대기 {rows.length}
      <span role="status" className="held-warn">{rows.some(row=>row.longWait)?' · 30분 넘게 기다린 말이 있어요':''}</span>
    </h4>}
    {rows.map(row=><div key={row.id} className="held-row">
      <p title={row.text}>
        <span className="held-reason">{row.queuePosition>0&&<b>{row.queuePosition}번째 · </b>}
          {row.queueReason||(unknown?'상태 확인 중':running?'하던 일이 끝나면 전달':'전달 준비 중')}</span>
        <ChatText text={row.text} inline/>
      </p>
      <div><button type="button" disabled={!!busy} onClick={()=>act(row,'now')}>지금 보내기</button>
        {!row.preset&&<button type="button" disabled={!!busy} onClick={()=>act(row,'edit')}>고치기</button>}
        <button type="button" disabled={!!busy} onClick={()=>act(row,'cancel')}>삭제</button></div>
    </div>)}
    {note&&<div className="now-note" role="status">{note}</div>}
  </section>;
}
