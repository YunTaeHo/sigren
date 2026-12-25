import {fileURLToPath} from 'node:url';
import {RULES_CORE,RULES_VER} from '../../shared/protocol/dict-v1.js';

const idPattern=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const sessionPattern=/^(?:orca|villager):[\w-]{6,100}$/;
let brief=fileURLToPath(new URL('./brief.mjs',import.meta.url));
export function setBriefPath(path){brief=String(path);}
const types={direct:'대화',request:'업무',result:'결과',notice:'알림'};

export function documentKind(source,villager){
 if(source==='human')return 'direct';
 if(source!=='work')return null;
 return villager?.kind==='result'?'result':['request','decision'].includes(villager?.kind)?'request':'notice';
}

// 접수가 불확실했던 전달은 늦게 도착할 수 있는 동안만 더 확인하고, 문서도 그동안만 연다.
export const LATE_MS=30*60000;
export const awaitingLate=(m,now=Date.now())=>!!m.mode&&m.state==='failed'&&m.result==='unconfirmed'&&now-m.doneAt<LATE_MS;
export const deliveryOpen=(m,now=Date.now())=>['sending','sent','checking'].includes(m.state)||awaitingLate(m,now);

// 원문은 기존 우체통에서 한 번만 보관한다. 조회는 세션과 전달 번호 둘 다 일치해야 한다.
export function deliveryDocument(box,key,id,now=Date.now()){
 if(!sessionPattern.test(key)||!idPattern.test(id))return null;
 const m=box.list(key).find(x=>x.key===key&&x.id===id);
 if(!m||!Object.hasOwn(types,m.documentKind)||!deliveryOpen(m,now))return null;
 if(m.state==='sent'&&now-(m.doneAt||m.at)>=14*86400000)return null;
 return {rulesVer:RULES_VER,rulesCore:RULES_CORE,delivery:{id,kind:m.documentKind,...(m.watchId?{watchId:m.watchId}:{}),
  ...(m.documentKind==='direct'?{}:{text:m.text})}};
}

// 직접 대화는 사용자 원문을 그대로 앞에 둔다. 업무·결과·알림은 내용 없이 조회 지시 한 줄만 보낸다.
export function deliveryWire(m){
 if(!sessionPattern.test(m.key)||!idPattern.test(m.id)||!Object.hasOwn(types,m.documentKind))throw Error('invalid_delivery');
 return (m.documentKind==='direct'?m.text+'\n':'')+
  '[시그렌 '+types[m.documentKind]+'] 먼저 node "'+brief+'" '+m.key+' --delivery '+m.id;
}

// 긴 과거 기록은 경로가 달라도 같은 번호로 찾는다. 모르는 번호로 기존 업무를 추정하지 않는다.
const marker=/^\[시그렌 (대화|업무|결과|알림)\] 먼저 node "[^"\n]*\/brief\.mjs" ((?:orca|villager):[\w-]{6,100}) --delivery ([0-9a-f-]{36})$/gm;
export function documentParts(raw,byId){
 const parts=[];
 let offset=0;
 const references=[...raw.matchAll(marker)];
 // 사용자가 과거 전달 명령까지 직접 인용했으면 바깥쪽의 대화 번호가 우선한다.
 const last=references.at(-1);
 if(last&&last.index+last[0].length===raw.length&&last[1]==='대화'){
  const m=byId.get(last[3]);
  if(m?.key===last[2]&&m.documentKind==='direct'&&raw.slice(0,last.index).trim()===m.text.trim().replace(/\r\n/g,'\n'))return [m];
 }
 for(const match of references){
  const [,kind,key,id]=match;
  const m=byId.get(id);
  const prefix=raw.slice(offset,match.index).replace(/^\s*(?:---\s+)?Queued #\d+\s*\n\n/,'').trim();
  if(!m||key!==m.key||types[m.documentKind]!==kind)continue;
  const expected=m.documentKind==='direct'?m.text.trim().replace(/\r\n/g,'\n'):'';
  if(prefix!==expected&&!(m.documentKind==='direct'&&prefix.startsWith('대표님이 지금 보내신 말입니다.')&&
    [null,...phases].some(p=>prefix===nowLine(p)+'\n'+expected)))continue;
  parts.push(m);
  offset=match.index+match[0].length;
 }
 return parts.length&&!raw.slice(offset).trim()?parts:[];
}

const AGENT_ONLY=/\n핵심 금지:[^\n]*\n먼저 node [^\n]*/g;
const REPLY_GUIDE=/\n+받았으면 먼저 [\s\S]*$/;
export function readableDelivery(raw,find){
 return raw.replace(marker,(whole,kind,key,id)=>{
  const message=find(key,id);
  if(message?.documentKind==='direct')return '';
  if(!message)return `[시그렌 ${kind}] 본문을 찾지 못했습니다. 주인에게 알려 주세요.`;
  return `[시그렌 ${kind}] ${message.text.replace(REPLY_GUIDE,'')}`;
 }).replace(AGENT_ONLY,'').trim();
}

export function withoutDeliveryCommand(raw){
 return raw.replace(marker,'').trim();
}

// 사용자 입력과 구분하기 위해 미리 정한 활동 이름만 사용한다.
const phases=new Set(['파일 살펴보기','명령 실행','웹에서 찾기','브라우저 다루기','할 일 정리','다른 AI와 일하기','파일 고치기','도구 사용']);
export function nowLine(phase){
 return '대표님이 지금 보내신 말입니다. '+(phases.has(phase)?'하던 일은 '+phase+'입니다. ':'')+'이 말이 그 일을 바꾸는 내용이면 반영하고, 다른 일이면 먼저 답한 뒤 하던 일로 돌아가세요.';
}
export function batchWire(batch,urgent,phase){
 const body=batch.map(deliveryWire).join('\n');
 return urgent?nowLine(phase)+'\n'+body:body;
}
