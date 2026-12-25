import {deliveryOpen,documentParts,withoutDeliveryCommand} from './delivery-document.mjs';
import {createHash} from 'node:crypto';

// 화면에서 보낸 인용도 자동 안내와 같은 문장일 수 있다. 본문은 발신 근거가 아니다.
export function originOf(m){
 if(m.source)return m.source;
 if(m.villager?.from==='human'||m.preset)return 'human';
 if(m.villager?.kind||m.label)return 'work';
 return 'unknown';
}

export function deliveryInfo(m,watch){
 const source=originOf(m);
 const info={source};
 if(source!=='work')return info;
 if(m.documentKind&&m.watchId){
  if(m.documentKind==='request')info.requestId=m.watchId;
  else info.resultId=m.watchId;
  return info;
 }
 if(watch?.target===m.key&&watch.outboxId===m.id)info.requestId=watch.id;
 // 짧은 표시 문구가 같아도 뒷부분의 근거가 다르면 두 건이다.
 if(m.documentKind==='result'||m.villager?.kind==='result'||m.text?.startsWith('[시그렌 지켜보기 결과] ')){
  info.resultId=createHash('sha256').update(JSON.stringify([m.key,m.villager?.from,m.text])).digest('hex').slice(0,24);
 }
 return info;
}

const trim=s=>String(s||'').replace(/\r\n/g,'\n').trim();
function payload(text,key){
 let s=trim(text);
 // 보내기 직전에 붙인 사람용 머리와 구형·신형 처리 안내만 걷어 짝을 찾는다.
 if(/^\[(요청|결과|전달|결정 필요|지시)\] [^\n]+\n보낸 쪽: /.test(s)&&s.includes('\n—\n'))s=s.slice(s.indexOf('\n—\n')+3);
 const slim=s.lastIndexOf('\n핵심 금지:');
 if(slim>=0&&s.endsWith(' '+key)&&s.slice(slim).includes('\n먼저 node '))s=s.slice(0,slim);
 const old='[대표 지시 · 시그렌 마을에서 직접]\n';
 if(s.startsWith(old)&&s.includes('\n1) 시작 전에 맥락을 읽으세요'))s=s.slice(old.length).split('\n1) 시작 전에 맥락을 읽으세요')[0];
 return s.trim();
}

// 오르카가 대기 중 여러 전송을 한 입력으로 기록할 수 있다.
// 모든 조각이 같은 대상의 전송 기록과 일치할 때만 분리한다.
function envelopes(raw,key){
 const ends=[...raw.matchAll(/\n핵심 금지:[^\n]*\n먼저 node "[^"\n]+\/brief\.mjs" ([\w:-]+)(?=\s|$)/g)];
 if(!ends.length||ends.some(m=>m[1]!==key)||!raw.endsWith(ends.at(-1)[0]))return [];
 let start=0;
 return ends.map(m=>{
  const end=m.index+m[0].length;
  const part=raw.slice(start,end).trim();
  start=end;
  return part;
 });
}

export function classifyTurns(key,rows,outgoing=[]){
 const documents=new Map(outgoing.filter(m=>m.key===key&&m.documentKind&&deliveryOpen(m)).map(m=>[m.id,m]));
 const orders=outgoing.filter(m=>m.key===key&&m.state==='sent'&&!m.documentKind);
 const byText=new Map();
 for(const m of orders){
  const text=trim(m.text);
  if(!text)continue;
  if(!byText.has(text))byText.set(text,[]);
  byText.get(text).push(m);
 }
 const used=new Set();
 function find(raw,at,wrapped){
  const body=payload(raw,key);
  const candidates=[...new Set([...(byText.get(raw)||[]),...(byText.get(body)||[])])].filter(m=>{
   if(used.has(m))return false;
   if(!at)return true;
   const end=m.doneAt||m.at;
   const delay=m.result==='queued'?1800000:60000;
   return at>=m.at-5000&&at<=end+(wrapped?6*3600000:delay);
  });
  const distance=m=>Math.abs(at-(m.doneAt||m.at));
  if(!at&&new Set(candidates.map(originOf)).size>1)return null;
  return candidates.sort((a,b)=>distance(a)-distance(b)||
    Number(originOf(b)==='human')-Number(originOf(a)==='human'))[0];
 }
 // 새 알림이 같은 공개 답의 입력보다 뒤에 기록될 수 있다. 원본의 답 대상과
 // 차례를 우선하고, 알림 자체나 시간 간격을 사람의 질문으로 간주하지 않는다.
 const inputs=new Map(),turns=new Map();
 let turn=null,notice=false;
 function bind(map,id,origin){
  if(id==null)return;
  map.set(id,map.has(id)?null:origin);
 }
 const result=[];
 for(const row of rows){
  if(!row||row.role!=='user'){
   if(!row){result.push(row);continue;}
   let origin=turn;
   if(row.role==='assistant'){
    if(row.replyTo!=null)origin=inputs.get(row.replyTo)??(turn?.source==='work'?turn:null);
    else if(row.turnId!=null&&turns.has(row.turnId))origin=turns.get(row.turnId)??turn;
    // 답을 기다리는 질문이 있어도 지켜보기 처리 결과의 수신자를 추정하지 않는다.
    else if(notice&&row.final&&!row.partial&&row.recipient==='user')origin={source:'human'};
   }
   result.push(origin?{...row,...origin}:row);
   continue;
  }
  turn=null;
  const raw=trim(row.text);
  // 직접 인용이 원문 전체와 일치하면 조각으로 해석하지 않는다.
  const matches=documentParts(raw,documents);
  const parts=matches.length?[]:envelopes(raw,key);
  const whole=matches.length?null:find(raw,row.at,parts.length===1);
  if(whole){matches.push(whole);used.add(whole);}
  else if(!matches.length&&parts.length>1&&!row.files?.length){
   for(const part of parts){
    const m=find(part,row.at,true);
    if(!m)break;
    used.add(m);matches.push(m);
   }
   if(matches.length!==parts.length){
    for(const m of matches)used.delete(m);
    matches.length=0;
   }
  }
  notice=false;
  if(!matches.length){
   bind(inputs,row.id,null);bind(turns,row.turnId,null);
   result.push({...row,text:withoutDeliveryCommand(raw),source:'unknown'});continue;
  }
  for(const m of matches){
   turn={source:originOf(m),deliveryId:m.id};
   result.push({...row,...turn,text:m.documentKind&&m.source==='work'?'내부 전달':m.text,...(matches.length>1?{id:[row.id??row.at,m.id]}:{})});
  }
  const personal=matches.filter(m=>originOf(m)==='human');
  const notices=matches.filter(m=>originOf(m)==='work'&&deliveryInfo(m).resultId);
  notice=notices.length>0&&personal.length+notices.length===matches.length;
  if(matches.length>1)turn=new Set(matches.map(originOf)).size===1?{source:turn.source}:null;
  bind(inputs,row.id,turn);
  if(!notice||personal.length)bind(turns,row.turnId,turn);
 }
 return result;
}
