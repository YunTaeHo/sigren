import {talkItems,reportOrder} from './talkItems.js';

import {containsSecret} from '../../../shared/protocol/msg-v1.js';

// 직접 인용에는 적용하지 않는다. 단순한 [요청]·[결과] 대신 전달 서식과 기계 표지를 확인한다.
const envelope=/^\s*(?:\[(?:시그렌 지켜보기(?: 결과| 요청| 알림)?|시그렌 회의실[^\]]*|부탁 · [^\]]+|부탁 [a-f0-9]{8}|대표 지시 · 시그렌 마을에서 직접)\]|\[(?:요청|전달|결과|지시|결정 필요)\][^\n]*\r?\n\s*보낸 쪽:|먼저 node [^\n]*brief\.mjs|(?:받았으면 먼저|끝나면 시그렌)[^\n]*(?:\/api\/agent\/watch|3줄 보고)|<\/?(?:system_message|villager_agent_message|recalled_memories|tool_result)\b)|핵심 금지:[^\n]*\r?\n먼저 node |\/api\/agent\/(?:watch|report)\s*\{/im;
function publicRow(x){
  return x && !x.hidden && !x.internal && !x.private && !x.isHidden && !x.toolCallId &&
    !x.isInternal && !x.isPrivate && !x.isReasoning && !x.isThinking && x.visible!==false &&
    !/^(?:tool|thinking|reasoning|analysis|internal|system)/i.test(x.type||'') &&
    x.root!==false && x.root!==0 && (!x.visibility||x.visibility==='public') &&
    (!x.recipient||['user','all'].includes(x.recipient)) &&
    (!x.channel||['final','commentary','public'].includes(x.channel)) &&
    (!x.phase||['final','final_answer','commentary'].includes(x.phase));
}
function unsafe(text){
  return containsSecret(text)||
    /<\/?(?:think(?:ing)?|analysis|reasoning|tool(?:_call|_result)?|function_calls?)\b|<\|(?:channel|im_start)\|>|-----BEGIN .*PRIVATE KEY/i.test(text)||
    /(?:authorization|cookie|password|passwd|secret|token|api[-_ ]?key|비밀번호|인증키|토큰)["']?\s*[:=]|\bbearer\s+|\b(?:sk-|gh[pousr]_|github_pat_|xox[baprs]-|AIza|eyJ)[\w.-]{4,}|\b[a-z][a-z0-9+.-]{0,15}:\/\/[^\s/:]+:[^\s/]+@/i.test(text);
}
function neutral(x){
  const row=x.h||x.m;
  if(!publicRow(row)||row.resultId||row.sensitive||row.isSensitive||row.automatic||row.machine||
    (x.h&&!['user','assistant'].includes(row.role))||typeof row.text!=='string'||!row.text.trim()||
    envelope.test(row.text)||unsafe(row.text))return null;
  return {t:'plain',at:x.at,k:x.h?'h'+x.k:'m'+(row.id??x.at),text:row.text,
    role:row.role||'user',partial:!!row.partial};
}
const visible=x=>x&&!x.hidden&&!x.private&&!x.internal&&x.visible!==false;
const validAt=at=>Number.isSafeInteger(at)&&at>0;

export function talkChannels({messages=[],orders=[],reports=[],local=[]}){
  // 보고함의 식별자는 세션+접수 시각이다. 같은 문장이라도 별도 보고를 함께 읽지 않는다.
  const distinct=new Map(),blocked=new Set();
  for(const r of reports){
    if(!validAt(r?.at))continue;
    if(!visible(r))blocked.add(r.at);
    else if(r.result)distinct.set(r.at,r);
  }
  const direct=[];
  for(const h of messages){
    if(!visible(h))continue;
    if((h.lane==='report'||h.lane==='direct')&&h.role==='assistant'&&!h.partial&&validAt(h.reportAt)&&h.text&&!distinct.has(h.reportAt)){
      distinct.set(h.reportAt,{at:h.reportAt,result:h.text});
    }
    if(h.lane==='report')continue;
    direct.push(h.lane==='direct'?{...h,source:'human'}:h.lane==='work'?{...h,source:'work'}:h);
  }
  const {items,work}=talkItems({messages:direct,orders:orders.filter(visible),local});
  const byDelivery=new Map(orders.map(m=>[m.id,m]));
  const chat=[],internal=[],automatic=[],seen=new Set();
  for(const x of items){
    const row=x.h||x.m;
    if(row.lane==='direct'||(!row.lane&&row.source==='human'))chat.push(x);
    else {
      const order=row.deliveryId&&byDelivery.get(row.deliveryId);
      if(order?.source==='work'||order?.resultId)continue;
      const plain=neutral(x);
      if(plain)chat.push(plain);
    }
  }
  for(const x of work){
    const m=x.m||byDelivery.get(x.h?.deliveryId);
    if(m?.resultId&&(x.m||x.h.role==='user')){
      if(!seen.has(m.resultId))automatic.push({at:m.at,id:m.resultId});
      seen.add(m.resultId);
    }else internal.push({at:x.at,reply:x.h?.role==='assistant'});
  }
  const linked=new Map();
  for(const x of chat){
    const h=x.h;
    if(h?.role==='assistant'&&h.lane==='direct'&&!h.partial&&validAt(h.reportAt))linked.set(h.reportAt,x);
  }
  const results=[];
  for(const [at,report] of distinct){
    if(blocked.has(at))continue;
    if(!linked.has(at)&&reportOrder(report,orders)){
      internal.push({at,reply:true});continue;
    }
    const ask=typeof report.ask==='string'?report.ask:report.ask?.q||'';
    results.push({t:'r',at,r:{...report,ask},times:[at],reasons:report.why?[report.why]:[]});
  }
  results.sort((a,b)=>b.at-a.at);
  // direct+reportAt은 공개 답 한 번과 해당 보고를 여는 칩 하나로 표시한다.
  const byTime=new Map(results.map(x=>[x.at,x]));
  const timeline=[...chat,...results.filter(x=>!linked.has(x.at)).reverse()]
    .sort((a,b)=>a.at-b.at).flatMap(x=>{
      const at=x.h?.reportAt;
      return linked.get(at)===x&&byTime.has(at)?[x,byTime.get(at)]:[x];
    });
  return {chat,timeline,results,automatic,internal};
}
