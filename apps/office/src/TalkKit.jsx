import {usePanelDraft} from './right-panels.js';
import {talkChannels} from './talk-channels.js';
import {reportReply,withReport} from './report-reply.js';
import TalkReports from './TalkReports.jsx';
import {useTalkHistory,useTalkScroll} from './useTalkHistory.js';
import {TalkNow,TalkHeld,useTalkWork} from './TalkWork.jsx';
import {splitHeld} from './talk-work.js';
import {useEffect,useRef,useState} from 'react';
import {TalkSchedule} from './TalkSchedule.jsx';
import {orderSessionAction,presetSessionAction,retryOrderAction} from './live.js';
import {histTime} from './person-text.js';
import {askConfirm} from './ask.js';
import {VIEW_KEY,myLine} from './talk-view.js';
import {useTalkLook,simpleTimeline} from './talk-look.js';
import {TalkMore} from './TalkMore.jsx';
import {hhmm} from './labels.js';
import {ChatText} from './ChatText.jsx';
import {getRuntimeOwner} from '../../../shared/owner-config.js';

export const MODEL_REF={current:null};
let PRESET_CACHE=null;
function usePresets(){
  const [p,setP]=useState(PRESET_CACHE);
  useEffect(()=>{if(PRESET_CACHE)return;fetch('/api/presets',{headers:{'x-sigren-read':'presets'}}).then(r=>r.json()).then(d=>{PRESET_CACHE=d.presets||[];setP(PRESET_CACHE);}).catch(()=>setP([]));},[]);
  return p||[];
}
const OB_KO={waiting:'보내는 중…',sending:'보내는 중…',sent:'전달됨 ✓',failed:'못 보냄'};
const OB_WHY={unavailable:'그 AI 상태를 못 읽음',lookup_failed:'AI 상태를 확인하지 못했어요',claude_not_installed:'연결한 AI를 찾지 못했어요',send_failed:'보내기에 실패했어요',unconfirmed:'보냈지만 저장 확인이 안 됐어요 · 다시 보내기 전에 확인해 주세요',busy:'앞 메시지 처리 중',keychain:'맥 잠금으로 인증 실패',rejected:'받는 쪽이 거절',invalid:'메시지 형식 오류',error:'연결 오류',self:'자기 자신에게 보냄'};
const obLine=(m,q)=>{if(m.state==='checking')return '보냈는지 확인 중 · 다시 보내지 않아도 돼요';if(m.mode==='now'&&m.state==='sent')return '지금 보냄 ✓';if(m.state==='sent'&&m.result==='queued')return `대기열에 들어감 ✓${q?` · ${q}번째`:''} · 지금 하는 일 끝나면 순서대로 읽어요 (다시 누를 필요 없음)`;if(m.state==='waiting'&&m.result)return `다시 보낼 예정 · ${OB_WHY[m.result]||m.result}`;if(m.state==='failed')return `못 보냄 · ${OB_WHY[m.result]||m.result||'이유 모름'}`;return OB_KO[m.state]||m.state;};
const EMPTY_TALK='아직 주고받은 말이 없어요.';
const emptyWords=(simple,results)=>{
  if(!simple)return `${EMPTY_TALK} 아래 버튼이나 입력칸으로 말을 걸어 보세요.`;
  return results.length?'주고받은 말은 없고 보고만 있어요. 위 「보고」에서 볼 수 있어요.':EMPTY_TALK;
};

export function TalkKit({s,replyTo,children}){
  const model=MODEL_REF.current;const presets=usePresets();const taRef=useRef(null);
  const [text,setText]=usePanelDraft('chat:'+s.key);const [local,setLocal]=useState([]);
  useEffect(()=>{const ta=taRef.current;if(!ta)return;ta.style.height='auto';ta.style.height=Math.min(ta.scrollHeight,260)+'px';},[text]);
  const rep=model?.reports?.[s.key];const ob=model?.outbox?.[s.key]||[];
  const reps=rep?[...(rep.hist||[]),rep]:[];
  const [hist,afterSend,earlier,pageState,disconnected]=useTalkHistory(s.key,s.zone==='work');
  const [reportRows,showReports]=useState(null);const [records,setRecords]=useState(false);
  const simple=useTalkLook()==='simple';
  const [reply,setReply]=useState(()=>reportReply(replyTo));
  useEffect(()=>{if(replyTo)setReply(reportReply(replyTo));},[replyTo]);
  useEffect(()=>{if(reply)taRef.current?.focus();},[reply]);
  const [nowWork,refreshWork]=useTalkWork(s.key,s.zone==='work');const running=!!nowWork?.running;
  const wait=splitHeld(ob,local);
  const {chat:items,timeline,automatic,internal:work,results}=talkChannels({messages:hist?.messages,orders:wait.orders,local:wait.local,reports:reps});
  const shown=simple?simpleTimeline(timeline):timeline;
  const last=items[items.length-1];
  const historyRow=x=>x?.t==='plain'?x:x?.h;
  const lastReplyAt=Math.max(0,...items.filter(x=>historyRow(x)?.role==='assistant').map(x=>x.at||0));
  const queued=ob.filter(m=>m.source==='human'&&m.state==='sent'&&m.result==='queued'&&m.at>lastReplyAt).sort((a,b)=>a.at-b.at);
  const queuePos=m=>{const i=queued.findIndex(x=>x.id===m.id);return i<0?null:i+1;};
  const latest=historyRow(items.findLast(historyRow));
  const working=s.zone==='work';
  const partial=latest?.role==='assistant'&&latest.partial;
  const waiting=last?.t==='me'&&last.m.state==='sent'&&last.m.result!=='queued'&&Date.now()-last.at<15*60000;
  const logRef=useTalkScroll(hist?.messages,`${simple}:${shown.length}`);
  const post=async(body,label)=>{
    const at=Date.now();
    setLocal(l=>[...l,{text:label,at,preset:body.preset||null}]);
    const o=await (body.preset?presetSessionAction(s.provider,s.id,body.preset):
      orderSessionAction(s.provider,s.id,body.text,body.mode,body.holdChoice));
    const update=o.status==='posted'?{id:o.outboxId,held:o.mode==='hold'}:{state:'failed',err:o.status||o.error};
    setLocal(l=>l.map(x=>x.at===at?{...x,...update}:x));
    if(o.status==='posted'){afterSend();refreshWork();}
    return o.error==='preview'||o.status==='preview';
  };
  const heldDone=(id,kind)=>{if(id)setLocal(l=>kind==='now'?l.map(x=>x.id===id?{...x,held:false}:x):l.filter(x=>x.id!==id));afterSend();refreshWork();};
  const send=async(now=true,holdChoice)=>{
    const body=text.trim();
    if(!body)return;
    const outgoing=withReport(reply,body);
    if(outgoing.length>4000){setQmsg('보고 인용을 포함해 4,000자 이내로 줄여 주세요.');return;}
    setQmsg('');
    setReply(null);
    setText('');
    const preview=await post({text:outgoing,mode:now?'now':'hold',holdChoice},outgoing);
    if(preview){
      let restored=false;
      setText(current=>{
        restored=!current;
        return current||text;
      });
      if(restored)setReply(current=>current??reply);
    }
  };
  const [qmsg,setQmsg]=useState('');
  const face=s.head?'👑':'🙂';
  const [view,setViewRaw]=useState(()=>{try{return localStorage.getItem(VIEW_KEY)||'sum';}catch{return 'sum';}});
  const setView=v=>{setViewRaw(v);try{localStorage.setItem(VIEW_KEY,v);}catch{}};const sum=view==='sum';
  if(!s?.id)return null;
  const openReports=(rows,all=false)=>{setRecords(all);showReports(rows);};
  const talkTo=`${s.head?s.team==='staff'?'실장':'팀장':'AI'}에게 말하기`;
  const onEnter=event=>{
    if(event.key!=='Enter'||event.shiftKey||event.nativeEvent.isComposing||event.keyCode===229)return;
    event.preventDefault();
    send();
  };
  const hasRecords=results.length+automatic.length+work.length>0;
  const bubble=(x,i)=>{
        if(x.t==='plain')return <div key={'plain:'+x.k} className="cb npc hist"><div>
          <div className="bub hist-bub"><ChatText text={x.text} partial={x.partial}/></div>
          <div className="cmeta">{x.role==='user'?'질문':x.partial?'답변 중':'답'}{x.at?' · '+histTime(x.at):''}</div>
        </div></div>;
        if(x.t==='r'&&simple)return <div key={'report:'+x.at} className="cb npc">
          <span className="cface">{face}</span>
          <div>
            <div className="bub ask-bub">
              <span className="qtag">정할 것</span>
              <div style={{fontWeight:700}}><ChatText text={x.r.ask}/></div>
            </div>
            <div className="cmeta">보고 · {histTime(x.at)} · <button type="button" className="link"
              aria-haspopup="dialog" onClick={()=>openReports([x])}>보고 보기</button></div>
          </div>
        </div>;
        if(x.t==='r')return <button key={'report:'+x.at} type="button" className="talk-result" aria-haspopup="dialog" onClick={()=>openReports([x])}>
          보고 완료 · {histTime(x.at)}</button>;
        if(x.t==='h'){
          const message=x.h;
          const input=message.role==='user';
          const mine=input&&message.source==='human';
          const sender=mine?getRuntimeOwner().call:x.work?'업무 전달':'보낸 쪽 확인 안 됨';
          return <div key={'h'+x.k} className={`cb ${mine?'me':'npc'} hist ${x.work?'alarm':''}`}>
            {!mine&&<span className="cface">{face}</span>}
            <div>
              <div className="bub hist-bub">
                <ChatText key={message.id??message.at} text={message.text} fold
                  partial={message.partial} summary={sum&&message.role==='assistant'} openFull={()=>setView('full')}/>
              </div>
              <div className="cmeta">{input?sender:message.partial?'답변 중':'답'}{message.at?` · ${histTime(message.at)}`:''}</div>
            </div>
          </div>;
        }
        if(x.t==='me'){
          const message=x.m;
          const short=sum&&message.state==='sent'&&message.result!=='queued';
          const mine=message.source==='human';
          const sender=x.work?'업무 전달 · ':mine?'':'보낸 쪽 확인 안 됨 · ';
          const failed=message.state==='failed';
          const preview=failed&&message.err==='preview';
          const status=failed&&message.err?`못 맡김 (${message.err})`:obLine(message,queuePos(message));
          const retry=async()=>{
            if(message.mode&&message.result==='unconfirmed'&&!await askConfirm('이미 전달됐을 수 있어요. 그래도 다시 보낼까요?'))return;
            if((await retryOrderAction(message.id)).ok)afterSend();
          };
          return <div key={message.id||'m'+i} className={mine?'cb me':'cb npc'}>
            <div className="bub"><ChatText text={short?myLine(message.text):message.text} fold/></div>
            {short?<div className="cmeta">{getRuntimeOwner().call} · {hhmm(message.at)}</div>:
              <div className={`cmeta st-${message.state}`}>{sender}
                {preview?<span role="alert">보기 전용이라 보내지 못했어요. 글을 복사해 두세요.</span>:message.state==='posting'?'맡기는 중…':status}
                {failed&&!preview&&message.id&&<button className="link" onClick={retry}>다시 보내기</button>} · {hhmm(message.at)}
              </div>}
          </div>;
        }
        return null;
  };
  return (<div className={`chat ${simple?'simple':''}`} onKeyDown={e=>e.stopPropagation()}>
    {s.head&&!simple&&<div className="chat-who"><span className="qtag head">팀장 · {s.headWhy}</span></div>}
    <div className="talk-view" role="group" aria-label="대화 보기">{[['sum','요약'],['full','정본']].map(([k,l])=><button key={k} className={view===k?'on':''} aria-pressed={view===k} onClick={()=>setView(k)}>{l}</button>)}{!simple&&<span className="talk-count">대화 {items.length}</span>}
      {simple&&running&&<span className="talk-running" role="status"><i className="now-dot" aria-hidden="true"/>작업 중</span>}
      <button type="button" className="report-chip" aria-haspopup="dialog" aria-expanded={!!reportRows} disabled={simple?!hasRecords:!results.length} onClick={()=>openReports(results,simple)}>보고 {results.length}</button>
    </div>
    {reportRows&&<TalkReports session={s.key} rows={reportRows} onReply={r=>{showReports(null);setReply(reportReply(r));}} time={histTime} close={()=>showReports(null)}>
      {records&&<div className="tr-more">
        {!!automatic.length&&<details><summary>자동 전달 · {automatic.length}건</summary>{automatic.map(x=><div key={x.id}>지켜보기 결과 도착 · {histTime(x.at)}</div>)}</details>}
        {!!work.length&&<details><summary>업무 기록 · {work.length}건</summary>{work.map((x,i)=><div key={i}>{x.reply?'내부 처리':'업무 전달'} · {histTime(x.at)}</div>)}</details>}
        <TalkSchedule s={s} names={model?.names}/>
      </div>}
    </TalkReports>}
    {children}
    <div className="chat-log" ref={logRef}>
      {hist?.nextBefore&&<button type="button" className="talk-earlier" disabled={pageState==='loading'} onClick={earlier}>
        {pageState==='loading'?'이전 대화 불러오는 중…':pageState==='error'?'이전 대화 다시 시도':'이전 대화 더 보기'}
      </button>}
      {!shown.length&&!working&&!disconnected&&<p className="chat-empty">{hist===null?'최근 대화를 불러오는 중이에요…':emptyWords(simple,results)}</p>}
      {shown.map(bubble)}
      {!simple&&!!automatic.length&&<details className="talk-work talk-auto"><summary>자동 전달 · {automatic.length}건</summary>
        {automatic.map(x=><div key={x.id} className="cmeta">지켜보기 결과 도착 · {histTime(x.at)}</div>)}
      </details>}
      {!simple&&!sum&&!!work.length&&<details className="talk-work"><summary>업무 기록 · {work.length}건</summary>
        {work.map((x,i)=><div key={i} className="cmeta">{x.reply?'내부 처리':'업무 전달'} · {histTime(x.at)}</div>)}
      </details>}
    </div>
    {disconnected&&<div className="chat-empty" role="status">최신 대화를 불러오지 못했어요. 자동으로 다시 연결하고 있어요.</div>}
    {!disconnected&&working&&!running&&!partial&&<div className="chat-empty" role="status">진행 상태 · 답변 준비 중</div>}
    {!disconnected&&!working&&waiting&&<div className="chat-empty" role="status">읽으면 여기로 답이 와요</div>}
    {!simple&&<TalkSchedule s={s} names={model?.names}/>}
    {!simple&&presets.length>0&&<div className="chips">{presets.map(p=><button key={p.id} className="chip plain" title={`${p.desc}\n\n${p.text}`} onClick={()=>post({preset:p.id},`「${p.label}」 부탁`)}>{p.label}</button>)}</div>}
    <div className="chat-input composer">
      {!simple&&<TalkNow session={s.key} work={nowWork}/>}
      <TalkHeld rows={wait.held} running={running} unknown={!!nowWork?.error} onDone={heldDone} onEdit={t=>{setText(old=>old.trim()?old+'\n\n'+t:t);taRef.current?.focus();}}/>
      {reply&&<div className="tr-quote"><span><strong>보고에 답장 · {histTime(reply.at)}</strong>
        <ChatText text={reply.title} inline/></span><button type="button" onClick={()=>{setReply(null);taRef.current?.focus();}} aria-label="보고 인용 빼기">✕</button></div>}
      <textarea ref={taRef} rows={2} value={text} maxLength={3500} aria-label={talkTo} placeholder={talkTo}
        onChange={event=>setText(event.target.value)} onKeyDown={onEnter}/>
      <div className="comp-bar">
        {simple&&<TalkMore label="더 보기" items={presets.map(preset=>({
          key:preset.id,label:preset.label,title:preset.desc,act:()=>post({preset:preset.id},`「${preset.label}」 부탁`),
        }))}/>}
        {!simple&&<span className="comp-hint">{running?'Enter 지금 보내기':'Enter 보내기'}</span>}
        {running&&(!simple||!!text.trim())&&<button type="button" className="send-now" disabled={!text.trim()} title="지금 하는 작업이 끝나면 전달해요" onClick={()=>send(false,'button')}>끝나면 보내기</button>}
        <button className="send" disabled={!text.trim()} onClick={()=>send()} aria-label={running?'지금 보내기':'보내기'} title={running?'작업 중에도 바로 전달해요':'보내기'}>➤</button>
      </div>
    </div>
    {qmsg&&<div className="comp-qmsg" role="status">{qmsg}</div>}
    {!simple&&<div className="chat-foot dim small">창을 닫아도 시그렌이 대신 전달해요. 답이 오면 마을에서 💬가 떠요. AI가 물은 것은 「내 차례」에 모여요. 머지·배포·외부 발송·돈이 드는 일은 하기 전에 대표님께 물어요.</div>}
  </div>);
}
