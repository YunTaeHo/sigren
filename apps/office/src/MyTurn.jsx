import {useState} from 'react';
import './my-turn.css';
import {ago} from './model.js';
import {setMarks} from './report-state.js';
import {openClaudeWhy,statusSummary,statusWords,talkTitle,turnCount,unsureNames,waitingRows,waitingWords} from './my-turn-words.js';

function Row({title,label,line,extra,about,buttons}){
  return <li className="myt-row">
    <div className="myt-words">
      <b>{title}</b>
      {line&&<p>{label&&<em>{label}</em>}{line}</p>}
      {extra&&<p>{extra}</p>}
      <small>{about}</small>
    </div>
    {buttons&&<div className="myt-buttons">{buttons}</div>}
  </li>;
}

function Section({title,count,note,children}){
  if(!count)return null;
  return <section className="myt-section"><h2>{title} <b>{count}</b>{note&&<small>{note}</small>}</h2><ul>{children}</ul></section>;
}

const WORDS={
  question:{open:'대화 열어 답하기',close:'답 없이 닫기'},
  stopped:{open:'대화 열기',close:'알겠어요'},
  unsent:{open:'대화 열어 다시 보내기',close:'알겠어요'},
  report:{open:'대화 열기',close:'읽었어요'},
};

function TalkRow({row,now,isKnown,onTalk,onClose}){
  const [busy,setBusy]=useState(false);
  const [failed,setFailed]=useState(false);
  const words=WORDS[row.kind];
  const close=async()=>{
    setBusy(true);
    setFailed(!await onClose(row));
    setBusy(false);
  };
  return <Row title={row.title} line={row.line} label={row.kind==='question'&&row.line?'보고':''}
    extra={row.also||(row.more?`이 말 앞에 물음이 ${row.more}개 더 있어요. 대화에서 함께 봐 주세요.`:'')}
    about={<>{row.name} · {ago(row.at,now)}{failed&&<span role="alert"> · 저장하지 못했어요. 다시 눌러 주세요.</span>}</>}
    buttons={<>
      {isKnown(row.key)
        ?<button type="button" className="myt-button main" onClick={()=>onTalk(row.key,row.report)}>{words.open}</button>
        :<span className="myt-nodoor">지금은 마을에 없는 대화예요</span>}
      <button type="button" className="myt-button" disabled={busy} onClick={close}>{words.close}</button>
    </>}/>;
}

function OpenClaude({openClaude}){
  if(openClaude.state!=='ok'){
    return <p className="myt-unsure" role="status">켜 둔 터미널 대화: 확인 안 됨. {openClaudeWhy(openClaude)}</p>;
  }
  const {rows}=openClaude;
  return <details className="myt-fold">
    <summary><b>켜 둔 터미널 대화 {rows.length}</b><span>{rows.length?statusSummary(rows):'지금 켜 둔 것이 없어요'}</span></summary>
    <ul className="myt-open">{rows.map(row=><li key={row.id} className={`is-${row.status}`}>
      <i>{statusWords(row)}</i><b>{talkTitle(row)}</b><small>{row.path}</small>
    </li>)}</ul>
    <p className="myt-empty">상태만 보여요. 말은 그 터미널에서 해 주세요. 폴더를 믿을지 묻는 첫 화면은 여기에 안 나와요.</p>
  </details>;
}

async function closeRow(row,reload){
  const saved=row.kind==='report'
    ?await setMarks(row.ids,{read:true,later:false})
    :await setMarks(row.ids.map(id=>'ask:'+id),{kind:'confirm'});
  await reload();
  return saved;
}

export default function MyTurn({turn,now,isKnown,onTalk}){
  const {data,failed,reload}=turn;
  const context={now,isKnown,onTalk,onClose:row=>closeRow(row,reload)};
  const talkRows=rows=>rows.map(row=><TalkRow key={`${row.kind}:${row.ids[0]}`} row={row} {...context}/>);
  const waiting=waitingRows(data?.openClaude);
  const isQuiet=data&&!failed&&!data.unsure.length&&data.openClaude.state==='ok'&&!turnCount(data);
  return <div className="page today my-turn"><div className="page-col">
    <header className="pg-head">
      <h1>내 차례</h1><p>여기 없는 일은 AI가 하고 있어요</p>
      <button className="x drawer-x" onClick={()=>window.dispatchEvent(new Event('sigren-close-drawer'))} title="닫기 (Esc)" aria-label="내 차례 닫기">✕</button>
    </header>
    {!data&&!failed&&<p className="myt-empty" role="status">확인하고 있어요…</p>}
    {failed&&<p className="myt-unsure" role="alert">지금은 확인 안 됨. {data?'아래는 마지막으로 읽은 내용이에요.':'시그렌이 켜져 있는지 봐 주세요.'}</p>}
    {data?.unsure.length>0&&<p className="myt-unsure" role="alert">확인 안 됨: {unsureNames(data).join(', ')}. 빠진 것이 있을 수 있어요.</p>}
    {isQuiet&&<p className="myt-empty" role="status">지금 기다리는 일이 없어요.</p>}
    {data&&<Section title="물어봤어요" count={data.questions.length}>{talkRows(data.questions)}</Section>}
    {data&&<Section title="멈췄어요" count={data.stopped.length}>{talkRows(data.stopped)}</Section>}
    <Section title="다른 터미널에서 답을 기다려요" count={waiting.length} note="그 터미널에서 답해 주세요">
      {waiting.map(row=><Row key={row.id} title={talkTitle(row)} line={waitingWords(row)} about={row.path}/>)}
    </Section>
    {data&&<Section title="새 보고" count={data.reports.length} note="정할 것은 없어요">{talkRows(data.reports)}</Section>}
    {data&&<OpenClaude openClaude={data.openClaude}/>}
  </div></div>;
}
