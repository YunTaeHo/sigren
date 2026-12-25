import {useRef,useState} from 'react';
import {FIRST_TASKS,ONBOARDING_STEPS} from '../../../shared/game-rules/onboarding.js';
import {CONNECTION_NAMES,failureText,helpText,toolHelp,waitingText} from './onboarding-text.js';
import {MdText} from './RichText.jsx';
import {useKeepFocus} from './keep-focus.js';
import './onboarding.css';

function StepList({step}){
  const position=ONBOARDING_STEPS.findIndex(item=>item.id===step);
  const reached=position<0?ONBOARDING_STEPS.length:position;
  const total=ONBOARDING_STEPS.length;
  const summary=reached<total
    ?`${total}단계 중 ${reached+1}단계 · 지금 할 일: ${ONBOARDING_STEPS[reached].label} · 끝난 단계 ${reached}개`
    :`${total}단계 모두 끝났어요`;
  return (<><ol className="onb-steps">
    {ONBOARDING_STEPS.map((item,index)=>(
      <li key={item.id} className={index<reached?'done':index===reached?'now':''} aria-current={index===reached?'step':undefined}>
        <b aria-hidden="true">{index<reached?'✓':index+1}</b>{item.label}
        <small>{index<reached?'완료':index===reached?'지금':'남음'}</small>
      </li>
    ))}
  </ol><p className="onb-now" role="status">{summary}</p></>);
}

function NameStep({flow}){
  const [draft,setDraft]=useState(flow.state?.suggestedName||'');
  const name=draft.trim();
  const submit=event=>{event.preventDefault();if(name&&!flow.busy)void flow.saveName(name);};
  return (<form onSubmit={submit}>
    <h2>어떻게 불러 드릴까요?</h2>
    <p>이것만 정하면 돼요. 실장과 팀장들의 이름과 역할은 미리 정해 두었어요.</p>
    <input className="askc-in" autoFocus aria-label="내 이름" placeholder="예: 민지" value={draft} maxLength={24} required
      onChange={event=>setDraft(event.target.value)}/>
    {name&&<p className="dim small">AI들이 「{name}님」이라고 불러요.</p>}
    <div className="askc-b"><button type="submit" className="btn primary" disabled={!name||!!flow.busy}>다음</button></div>
  </form>);
}

function ConnectionPicker({flow}){
  const {engine,choices=[]}=flow.tools||{};
  if(choices.length<2)return null;
  return (<div className="onb-picker" role="group" aria-label="쓸 AI 고르기">
    {choices.map(choice=><button key={choice.id} className="btn" aria-pressed={choice.id===engine} disabled={!!flow.busy||choice.id===engine}
      onClick={()=>flow.choose(choice.id)}>{choice.id===engine?'✓ ':''}{choice.label}<small>{choice.state==='ready'?'준비됨':'준비 필요'}</small></button>)}
    <p className="dim small">하나만 있으면 돼요.</p>
  </div>);
}

const COMMAND=/`([^`]+)`/;
function TodoLine({text}){
  const [before,command,after]=text.split(COMMAND);
  return <>{before}{command&&<code className="onb-command">{command}</code>}{after}</>;
}

function ToolStep({flow}){
  if(!flow.tools)return (<><h2>쓸 수 있는 AI를 찾고 있어요</h2><p>AI 사용량은 쓰지 않아요.</p>
    {flow.error&&<div className="askc-b"><button className="btn primary" disabled={!!flow.busy} onClick={flow.checkTools}>다시 확인</button></div>}</>);
  const help=toolHelp(flow.tools.state);
  return (<>
    <h2>{help.title}</h2>
    <ol className="onb-todo">{help.todo.map(line=><li key={line}><TodoLine text={line}/></li>)}</ol>
    <ConnectionPicker flow={flow}/>
    {flow.changing&&flow.tools.choices.length>1&&<p className="small">연결을 바꾸면 마을 사람들의 대화도 그 연결의 것으로 바뀌어요. 되돌리면 전에 하던 대화가 다시 나와요.</p>}
    <div className="askc-b">
      {flow.changing&&<button className="btn" disabled={!!flow.busy} onClick={flow.keepConnection}>이 연결로 쓰기</button>}
      <button className="btn primary" disabled={!!flow.busy} onClick={flow.checkTools}>{flow.busy==='tools'?'확인 중…':'다시 확인'}</button>
    </div>
    {flow.tools.state==='unknown'&&<button className="onb-link" disabled={!!flow.busy} onClick={flow.connect}>그래도 실장 연결해 보기 (AI 사용량을 써요)</button>}
  </>);
}

const LIMITS={
  claude:'실장은 글쓰기, 정리, 웹에서 찾기, 작업 폴더 안 파일 다루기를 해요. 프로그램 실행과 로그인한 사이트 보기는 하지 못해요.',
};

function StaffStep({flow,ownerCall}){
  const engine=flow.tools?.engine||'claude';
  const name=CONNECTION_NAMES[engine];
  return (<>
    <h2>{name} 준비가 끝났어요. 실장을 연결할까요?</h2>
    <p>실장 대화가 하나 생겨요. 다른 팀장은 처음 일을 맡길 때 자동으로 연결돼요.</p>
    <p className="onb-note">연결하면 실장이 첫인사를 해요. 이때부터 <b>본인 {name} 계정의 AI 사용량</b>을 써요.</p>
    {LIMITS[engine]&&<p className="small">{LIMITS[engine]}</p>}
    <p className="dim small">보내기·삭제·결제·공개는 항상 {ownerCall}께 먼저 물어봐요.</p>
    <ConnectionPicker flow={flow}/>
    <div className="askc-b">
      <button className="btn primary" disabled={!!flow.busy} onClick={flow.connect}>{flow.busy==='connect'?'연결 중…':'실장 연결하기'}</button>
    </div>
  </>);
}

export function TaskAnswer({flow,onTalk}){
  const {id,answer,arrived,slow,failure,stopped}=flow.state.task;
  const talk=()=>{flow.pause();onTalk();};
  const waiting=waitingText({arrived,slow,stopped});
  if(!answer)return (<>
    <h2>{waiting.title}</h2>
    <p>{waiting.body}</p>
    {failure&&<p className="warn small">{failureText(failure)}</p>}
    <div className="askc-b">
      <button className="btn" onClick={talk}>대화 보기</button>
      {(stopped||slow&&!arrived)&&<button className="btn primary" disabled={!!flow.busy} onClick={()=>flow.startTask(id)}>다시 맡기기</button>}
      {slow&&<button className="btn" disabled={!!flow.busy} onClick={flow.finish}>답은 나중에 보고 시작하기</button>}
    </div>
  </>);
  return (<>
    <h2>첫 답이 왔어요</h2>
    <div className="onb-answer" tabIndex={0} role="region" aria-label="첫 답"><MdText text={answer}/></div>
    <div className="askc-b">
      <button className="btn" onClick={talk}>대화 이어 하기</button>
      <button className="btn primary" disabled={!!flow.busy} onClick={flow.confirmTask}>확인했어요</button>
    </div>
  </>);
}

function TaskStep({flow,onTalk}){
  if(flow.state.task)return <TaskAnswer flow={flow} onTalk={onTalk}/>;
  return (<>
    <h2>실장에게 첫 일을 맡겨 볼까요?</h2>
    <p>하나를 고르면 바로 맡겨요. 밖으로 보내는 일은 없어요.</p>
    <div className="onb-choices" role="group" aria-label="맡길 첫 일">
      {FIRST_TASKS.map(task=><button key={task.id} className="btn" disabled={!!flow.busy} onClick={()=>flow.startTask(task.id)}>{task.label}</button>)}
    </div>
    {flow.busy==='task'&&<p className="dim small">맡기는 중이에요. 20초쯤 걸릴 수 있어요.</p>}
  </>);
}

function DoneStep({flow}){
  return (<>
    <h2>준비가 끝났어요</h2>
    <p>이제 실장에게 하고 싶은 일을 말하면 돼요. AI가 물어본 것과 멈춘 것은 위 「내 차례」에 모여요.</p>
    <p className="dim small">다른 터미널에 켜 둔 Claude Code가 답을 기다려도 「내 차례」에 보여요.</p>
    <div className="askc-b">
      <button className="btn primary" onClick={flow.finish}>시작하기</button>
    </div>
  </>);
}

function HelpRow({flow}){
  const [copied,setCopied]=useState('');
  const label=ONBOARDING_STEPS.find(item=>item.id===flow.step)?.label||'끝';
  const copy=async()=>{
    try{
      await navigator.clipboard.writeText(helpText({step:label,engine:flow.tools?.engine,state:flow.tools?.state,error:flow.error}));
      setCopied('복사했어요. 시그렌을 알려 준 분께 붙여 넣어 주세요.');
    }catch{setCopied('복사하지 못했어요. 이 화면을 찍어 보내 주세요.');}
  };
  return (<div className="onb-foot">
    <button className="onb-link" onClick={copy}>도움 받을 글 복사</button>
    {flow.state?.named&&flow.step!=='done'&&<button className="onb-link" onClick={flow.later}>나중에 하기</button>}
    {copied&&<span role="status">{copied}</span>}
  </div>);
}

const STEPS={name:NameStep,tools:ToolStep,staff:StaffStep,task:TaskStep,done:DoneStep};

export default function Onboarding({flow,ownerCall,onTalk,covered}){
  const dialog=useRef(null);
  useKeepFocus(dialog,Boolean(flow.state&&flow.open));
  if(!flow.state)return null;
  if(!flow.open){
    if(flow.state.finished||covered)return null;
    return <button className="onb-chip" onClick={flow.reopen}>🧭 처음 안내 이어 하기</button>;
  }
  const Step=STEPS[flow.step];
  return (<div ref={dialog} className="askc-back" role="dialog" aria-modal="true" aria-label="처음 안내">
    <div className="askc onb">
      <StepList step={flow.step}/>
      <Step flow={flow} ownerCall={ownerCall} onTalk={onTalk}/>
      {flow.error&&<p className="warn small" role="alert">{failureText(flow.error)}</p>}
      <HelpRow flow={flow}/>
    </div>
  </div>);
}
