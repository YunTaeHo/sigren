import {originOf} from './talk-source.mjs';
import {SETUP_PROMPT_MARKER} from './resident-prompt.mjs';
import {replyMark,reportReply} from '../../shared/game-rules/report-reply.js';

const DELIVERY=/^\[시그렌 (대화|업무|결과|알림)\] 먼저 node "[^"\n]*" \S+ --delivery ([0-9a-f-]{36})$/gm;
const TEAM_RESULT=/^\[팀장 (결과 도착|확인 필요) · /;
const FIRST_REQUEST=/^첫 요청: ([\s\S]*)$/m;
const NOT_SPEECH=[/```[\s\S]*?(```|$)/g,/`[^`\n]*`/g,/https?:\/\/\S+/g];
const ASKS_POLITELY=/[가-힣]\s*주(세요|십시오|시겠|실래|실 수|시면|시기|셔야)|부탁\s*(드|합니다|해요)/;
const ASKS_CASUALLY=/(알려|골라|정해|말씀해|말해|답해|선택해|결정해|허락해)\s*(줘|주실)/;
const CLOSING_WORDS=[
  /(필요하|궁금하|원하|(점|것|게|일|문제|질문|의견|부분)이?\s*있으|생기)(시|신다)?면\s*((언제든지?|편하게|편히|다시|바로)\s*)*(말씀해|말해|알려|물어봐|요청해)\s*주/g,
  /(^|[.!,(]\s*|(점|것|게|일|부분)(은|이|도)?\s*)언제든지?\s*((편하게|편히|다시|바로)\s*)*(말씀해|말해|알려|물어봐|요청해)\s*주/g,
  /(잠시만|조금만)\s*기다려\s*주/g,
  /참고해\s*주/g,
  /잘\s*부탁\s*드/g,
];
const SHOWN_LINES=3;
const LINE_LIMIT=200;
const AUDIENCE_RANK={none:0,staff:1,auto:2,owner:3};

export const questionText=ask=>String((typeof ask==='object'?ask?.q:ask)||'').trim();

function wordsOf(message){
  if(typeof message?.content==='string')return message.content;
  if(!Array.isArray(message?.content))return '';
  return message.content.filter(block=>block.type==='text').map(block=>block.text).join('\n');
}

const withoutClosing=line=>CLOSING_WORDS.reduce((left,pattern)=>left.replace(pattern,' '),line);
const asksToAnswer=line=>ASKS_POLITELY.test(line)||ASKS_CASUALLY.test(line);
const asksSomething=line=>/[?？]/.test(line)||asksToAnswer(withoutClosing(line));

export function questionLines(text){
  const speech=NOT_SPEECH.reduce((left,pattern)=>left.replace(pattern,' '),String(text||'')).replace(/\*\*|__/g,'');
  return speech.split('\n').filter(asksSomething)
    .map(line=>line.replace(/^[\s>#*\-\d.)]+/,'').replace(/\s+/g,' ').trim())
    .filter(line=>/[\p{L}\p{N}]/u.test(line))
    .map(line=>line.length>LINE_LIMIT?'…'+line.slice(-LINE_LIMIT):line);
}

export function senderOf(text,at,{findDelivery,isDelegated}){
  const deliveries=[...text.matchAll(DELIVERY)].map(([,kind,id])=>({kind,message:findDelivery(id)}));
  if(deliveries.length){
    const direct=deliveries.filter(({kind,message})=>message?originOf(message)==='human':kind==='대화');
    if(!direct.length)return {audience:'auto'};
    return {audience:'owner',wroteAt:Math.max(...direct.map(({message})=>message?.at||at))};
  }
  if(TEAM_RESULT.test(text))return {audience:'auto'};
  const isSetup=text.startsWith(SETUP_PROMPT_MARKER);
  const request=isSetup?FIRST_REQUEST.exec(text)?.[1]||'':text;
  if(!request)return {audience:'none'};
  if(isDelegated(request.trim()))return {audience:'staff'};
  return {audience:'owner',wroteAt:at};
}

const leftAfter=(questions,wroteAt)=>questions
  .map(question=>({...question,asked:question.asked.filter(({at})=>at>wroteAt)}))
  .filter(({asked})=>asked.length);

export function talkQuestions(events,senders){
  let pending=[];
  let turn=null;
  for(const {kind,at,message} of events){
    if(kind==='turnEnd'){turn=null;continue;}
    const text=wordsOf(message);
    if(kind==='input'){
      const sender=senderOf(text,at,senders);
      if(sender.audience==='owner')pending=leftAfter(pending,sender.wroteAt);
      turn??={startedAt:at,audience:'none'};
      if(AUDIENCE_RANK[sender.audience]>AUDIENCE_RANK[turn.audience])turn.audience=sender.audience;
      continue;
    }
    if(message?.role!=='assistant'||message.stopReason==='notice')continue;
    if(turn&&AUDIENCE_RANK[turn.audience]<AUDIENCE_RANK.auto)continue;
    const lines=questionLines(text);
    if(!lines.length)continue;
    const startedAt=turn?.startedAt??at;
    const same=pending.find(question=>question.startedAt===startedAt);
    const asked=lines.map(line=>({line,at}));
    if(same)Object.assign(same,{at,asked:[...same.asked,...asked]});
    else pending.push({startedAt,at,asked});
  }
  return pending.map(({startedAt,at,asked})=>({startedAt,at,lines:[...new Set(asked.map(({line})=>line))]}));
}

export function ownerWords(events,senders){
  return events.filter(event=>event.kind==='input').map(event=>({text:wordsOf(event.message),at:event.at}))
    .filter(({text,at})=>senderOf(text,at,senders).audience==='owner').map(({text})=>text);
}

export function reportEntries(report){
  if(!report)return [];
  return [...(report.hist||[]),report].filter(entry=>entry?.at&&entry.result);
}

export function reportQuestions(report,words){
  return reportEntries(report).filter(entry=>questionText(entry.ask)).filter(entry=>{
    const reply=reportReply(entry);
    return !reply||!words.some(text=>text.includes(replyMark(reply)));
  });
}

const shownLines=lines=>({line:lines.slice(-SHOWN_LINES).join('\n'),...(lines.length>SHOWN_LINES?{more:lines.length-SHOWN_LINES}:{})});

export function questionRows({key,report,events,senders}){
  const talks=talkQuestions(events,senders);
  const used=new Set();
  const rows=reportQuestions(report,ownerWords(events,senders)).map(entry=>{
    const talk=talks.find(question=>!used.has(question)&&entry.at>=question.startedAt&&entry.at<=question.at);
    if(talk)used.add(talk);
    return {
      kind:'question',key,at:entry.at,title:questionText(entry.ask),line:entry.result,
      ...(talk?{also:shownLines(talk.lines).line}:{}),
      report:{at:entry.at,result:entry.result},ids:[`${key}@${entry.at}`,...(talk?[`${key}@${talk.at}`]:[])],
    };
  });
  const spoken=talks.filter(question=>!used.has(question)).map(question=>{
    const {line,more}=shownLines(question.lines);
    return {kind:'question',key,at:question.at,title:line,...(more?{more}:{}),ids:[`${key}@${question.at}`]};
  });
  return [...rows,...spoken];
}
