import {classifyTurns,originOf} from './talk-source.mjs';
import {createHash} from 'node:crypto';
import {containsSecret} from '../../shared/protocol/msg-v1.js';

// 일반 조회의 결과·캐시는 사용하지 않는다. 내부 이벤트를 메시지로 승격하지 않는다.
function visible(x){
  return x && !x.hidden && !x.internal && !x.private && !x.isHidden && !x.toolCallId &&
    !x.isInternal && !x.isPrivate && !x.isReasoning && !x.isThinking && x.visible!==false &&
    !/^(?:tool|thinking|reasoning|analysis|internal|system)/i.test(x.type||'') &&
    x.root!==false && x.root!==0 && (!x.visibility||x.visibility==='public') &&
    (!x.recipient||['user','all'].includes(x.recipient)) &&
    (!x.channel||['final','commentary','public'].includes(x.channel)) &&
    (!x.phase||['final','final_answer','commentary'].includes(x.phase));
}
function publicText(content){
  if(typeof content==='string')return content;
  if(!Array.isArray(content))return '';
  return content.filter(b=>visible(b)&&b.type==='text'&&typeof b.text==='string').map(b=>b.text).join('\n');
}
export const withoutCitationTags=text=>String(text).replace(/<\/?citation\b[^>]*>/gi,'');
function unsafe(text){
  return containsSecret(text)||
    /<\/?(?:think(?:ing)?|analysis|reasoning|tool(?:_call|_result)?|function_calls?)\b|<\|(?:channel|im_start)\|>|-----BEGIN .*PRIVATE KEY/i.test(text)||
    /(?:authorization|cookie|password|passwd|secret|token|api[-_ ]?key|비밀번호|인증키|토큰)["']?\s*[:=]|\bbearer\s+|\b(?:sk-|gh[pousr]_|github_pat_|xox[baprs]-|AIza|eyJ)[\w.-]{4,}|\b[a-z][a-z0-9+.-]{0,15}:\/\/[^\s/:]+:[^\s/]+@/i.test(text);
}
function partial(x){
  return x.partial===true||x.isPartial===true||x.streaming===true||x.status==='streaming';
}

// 연결 근거는 판정에만 쓰고 외부 응답에 원본 식별자를 복사하지 않는다.
function evidence(outer,inner=outer){
  return {
    turnId:inner.turnId??outer.turnId,
    replyTo:inner.replyToMessageId??inner.replyTo??outer.replyToMessageId??outer.replyTo,
    recipient:inner.recipient??outer.recipient,
    commentary:[outer,inner].some(x=>x.channel==='commentary'||x.phase==='commentary'),
    final:(inner.stopReason==='stop'&&inner.recipient==='user')||[outer,inner].some(x=>x.channel==='final'||['final','final_answer'].includes(x.phase))
  };
}
export function orcaRow(row){
  const body=JSON.parse(row.p);
  if(!visible(body)||!visible(body.body)||!Array.isArray(body.body.blocks))return null;
  return {...evidence(body,body.body),role:row.r,at:Number(body.observedAt)||null,text:publicText(body.body.blocks).trim(),
    id:body.messageId??body.body.messageId??[row.sequence,row.sequence_index].join('.'),partial:partial(body)||partial(body.body)};
}
export function villagerRow(row,files){
  const body=JSON.parse(row.body),m=body.message;
  if(!visible(body)||!visible(m))return null;
  const user=row.kind==='input'&&m.role==='user';
  if(!user&&(row.kind!=='message'||m.role!=='assistant'))return null;
  const stopped=['stop','length','notice'].includes(m.stopReason);
  if(!user&&!stopped&&m.stopReason!=='toolUse'&&!partial(m)&&!partial(body))return null;
  return {...evidence(body,m),role:m.role,at:row.at,id:m.id??row.seq,text:user?publicText(m.content):withoutCitationTags(publicText(m.content)),
    files:user?files(body):[],partial:!user&&!stopped};
}
export function orcaEntries(result,id){
  if(!result||(result.orcaSessionId&&result.orcaSessionId!==id))throw new Error('unavailable');
  return (result.entries||[]).filter(e=>e?.kind==='message'&&visible(e))
    .map(e=>({...evidence(e),role:e.role,at:e.observedAt??null,text:e.text,id:e.messageId??e.id??e.sequence,partial:partial(e)}));
}

// 최근 한 쪽만으로 직접 대화를 찾을 수 없을 때 이전 기록을 제한적으로 읽는다.
// 페이지는 최신순이며 원본 순번을 사용한다. 빈 블록이나 도구 호출은 대화 수에 넣지 않는다.
const TURNS=12;
export const HISTORY_LIMIT=1200;
function position(raw){
  if(Number.isSafeInteger(raw?.seq))return {seq:raw.seq};
  if(Number.isSafeInteger(raw?.sequence))return {sequence:raw.sequence,sequence_index:raw.sequence_index};
  return null;
}
export function readWindow(key,orders,page,decode,window={}){
  const expected=orders.filter(m=>m.key===key&&m.state==='sent'&&originOf(m)==='human').slice(-TURNS);
  const oldest=expected[0]?.at;
  const rows=[];
  let cursor=window.before??null,inputs=0,nextCheck=oldest?1:TURNS;
  const positions=[];
  let more=false;
  for(let n=0;n<HISTORY_LIMIT;n+=60){
    const batch=page(cursor);
    if(!batch.length){more=false;break;}
    more=batch.length===60;
    cursor=batch.at(-1);
    for(const raw of batch){
      let row;
      try{row=decode(raw);}catch{row=null;}
      const pos=position(raw);
      positions.push(pos);
      rows.push(row&&pos?{...row,seq:pos.seq??pos.sequence,seqIndex:pos.sequence_index??0}:row);
      if(row?.role==='user'&&row.text)inputs++;
    }
    if(batch.length<60)break;
    if(window.history)continue;
    if(oldest&&rows.at(-1)?.at>oldest+5000)continue;
    if(inputs>=nextCheck){
      nextCheck=inputs+TURNS+1;
      const turns=classifyTurns(key,rows.slice().reverse(),orders).filter(r=>r?.role==='user');
      const direct=new Set(turns.filter(r=>r.source==='human').map(r=>r.deliveryId));
      if(expected.length&&expected.every(m=>direct.has(m.id)))break;
      if(turns.filter(r=>r.source!=='work').length>=TURNS)break;
    }
  }
  // 가장 오래된 답의 질문이 다음 묶음에 있으면 그 답도 다음으로 넘긴다.
  // 한 차례가 상한보다 길어도 반드시 커서가 전진해야 한다.
  if(more&&positions.at(-1)){
    more=page(positions.at(-1)).length>0;
    const start=rows.findLastIndex(r=>r?.role==='user');
    if(more&&start>=0){rows.length=start+1;positions.length=start+1;}
  }
  const top=positions[0];
  const upper=top&&('seq' in top?{seq:top.seq+1}:{...top,sequence_index:top.sequence_index+1});
  Object.defineProperty(rows,'window',{value:{upper,older:more?positions.at(-1):null}});
  return rows.reverse();
}

// 보고가 실제로 같은 시점에 접수됐고 본문도 일치할 때만 연결한다.
// 질문을 건너뛰거나 직접 인용·진행 중인 답을 보고로 바꾸지 않는다.
function separate(messages,latest,retain){
  const reports=latest?[latest,...(latest.hist||[]).slice(-19)]:[];
  const normalize=text=>text.replace(/\s+/g,' ').trim();
  const starts=new Map();
  let start=-Infinity;
  for(const m of messages){
    if(m.role==='user')start=m.at??Infinity;
    else starts.set(m,start);
  }
  const used=new Set();
  let boundary=Infinity;
  for(let i=messages.length-1;i>=0;i--){
    const m=messages[i];
    m.lane=m.source==='human'?'direct':m.source==='work'?'work':'unknown';
    if(m.role==='user'){boundary=m.at??-Infinity;continue;}
    if(m.partial||!m.at||m.files?.length||m.text.length>=4000)continue;
    const match=reports.filter(r=>!used.has(r)&&r.at>=starts.get(m)&&r.at<boundary&&Math.abs(r.at-m.at)<60000&&
      Number.isSafeInteger(r.at)&&typeof r.result==='string'&&normalize(r.result)===normalize(m.text)).sort((a,b)=>Math.abs(a.at-m.at)-Math.abs(b.at-m.at))[0];
    if(match){if(m.lane!=='direct')m.lane='report';m.reportAt=match.at;used.add(match);}
  }
  if(retain)return messages;
  return recentSelection(messages);
}
export function recentSelection(messages){
  // 질문과 그 답을 한 차례로 유지한다. 긴 진행 중계도 이전 질문을 밀어내지 않는다.
  const turns={direct:0,unknown:0},counts={work:0,report:0};
  const keep=new Set();
  let replies=0,first;
  for(let i=messages.length-1;i>=0;i--){
    const m=messages[i];
    if(m.role==='user'){
      // 독립된 보고가 질문 없이 이어져도 첫 공개 답과 마지막 응답은 보존한다.
      if(first)keep.add(first);
      first=null;replies=0;
    }
    if(m.lane==='work'||m.lane==='report'){
      if(++counts[m.lane]<=12)keep.add(m);
    }else if(m.role==='user'){
      if(++turns[m.lane]<=TURNS)keep.add(m);
    }else if(turns[m.lane]<TURNS){
      if(++replies<=11)keep.add(m);
      first=m;
    }
  }
  if(first)keep.add(first);
  return messages.filter(m=>keep.has(m));
}

export function messagesFor(key,rows,outgoing=[],latest=null,retain=false){
  const messages=new Map();
  let turn='start',index=0;
  for(const row of classifyTurns(key,rows,outgoing)){
    if(!row||!['user','assistant'].includes(row.role))continue;
    const text=typeof row.text==='string'?row.text:'';
    const at=Number.isFinite(row.at)?row.at:null;
    if(row.role==='user'){turn=row.id??at??text;index=0;}
    // 원본 번호가 없는 터미널 기록은 질문과 답 순번으로 식별한다. 작성 중인 답 본문은 쓰지 않는다.
    const source=row.id??[turn,index++];
    const id=createHash('sha256').update(JSON.stringify([key,row.role,source])).digest('hex').slice(0,24);
    const files=row.files?.slice(0,4);
    if(text.length>65536||unsafe(text)||(!text.trim()&&!files?.length)){messages.delete(id);continue;}
    const clean=text.replace(/(?:orca|villager):[A-Za-z0-9_-]{14,100}/g,'[담당자]')
      .replace(/\n핵심 금지:[^\n]*\n먼저 node [^\n]*/g,'')
      .replace(/\n+받았으면 먼저 [^\n]*\/api\/agent\/watch[\s\S]*$/,'');
    const msg={id,role:row.role,at,text:row.role==='assistant'?clean:clean.slice(0,4000),partial:row.role==='assistant'&&row.partial===true};
    if(Number.isSafeInteger(row.seq)){msg.seq=row.seq;msg.seqIndex=row.seqIndex??0;}
    if(row.source)msg.source=row.source;
    if(row.deliveryId)msg.deliveryId=row.deliveryId;
    if(files)msg.files=files;
    messages.set(id,msg);
  }
  return separate([...messages.values()],latest,retain);
}

// 화면의 6초 제한보다 먼저 조회를 끝낸다. 취소를 무시한 원본도 늦게 캐시를 바꾸지 못한다.
export async function readWithin(load,timeoutMs=4500){
  const controller=new AbortController();
  let timer;
  const timeout=new Promise((_,reject)=>{
    timer=setTimeout(()=>{reject(Error('timeout'));controller.abort();},timeoutMs);
  });
  try{return await Promise.race([load(controller.signal),timeout]);}
  finally{clearTimeout(timer);}
}

export function createLiveRecent({pages,readVillager,readJournal,readTerminal,orders=()=>[],reports=()=>null,now=Date.now,timeoutMs}){
  const cache=new Map(),pending=new Map();
  let starts=[],sequence=0;
  async function load(key,signal){
    const [provider,id]=key.split(':'),history=orders(key);
    if(provider==='villager')return {rows:await readVillager(id,history)};
    const rows=await readJournal(id,history);
    // 숨김 처리된 기록을 다른 경로로 다시 읽지 않는다.
    if(rows.length)return {rows};
    signal.throwIfAborted();
    const terminal=await readTerminal(id,signal);
    return {rows:orcaEntries(terminal,id),state:terminal.state??null};
  }
  const error=reason=>({messages:[],error:reason,...(pages?{nextBefore:null}:{})});
  return function read(key,live=true){
    const t=now(),hit=cache.get(key),slot=live?key:'normal:'+key;
    // 오래 걸리는 일반 조회는 실시간 조회를 막지 않는다. 반대 방향은 최신 요청을 공유한다.
    if(pending.has(key))return pending.get(key);
    if(hit&&(!live||hit.live)&&t-hit.at<hit.ttl)return Promise.resolve(hit.value);
    if(pending.has(slot))return pending.get(slot);
    starts=starts.filter(at=>t-at<1000);
    if(pending.size>=4||starts.length>=12)return Promise.resolve(error('busy'));
    starts.push(t);
    const seq=++sequence;
    const request=readWithin(signal=>load(key,signal),timeoutMs)
      .then(({rows,state})=>{
        const value=pages?pages.first(key,rows):{messages:messagesFor(key,rows,orders(key),reports(key))};
        if(!live&&state!==undefined)value.state=state;
        return value;
      })
      .catch(()=>error('unavailable'))
      .then(value=>{
        const newer=cache.get(key);
        if(newer&&newer.seq>seq)return newer.value;
        if(!live&&pending.has(key))return pending.get(key);
        if(!value.error){
          const ttl=live||value.messages.some(m=>m.partial)?750:20000;
          cache.delete(key);
          cache.set(key,{at:now(),value,seq,live,ttl});
          if(cache.size>64)cache.delete(cache.keys().next().value);
        }
        return value;
      }).finally(()=>pending.delete(slot));
    pending.set(slot,request);
    return request;
  };
}
