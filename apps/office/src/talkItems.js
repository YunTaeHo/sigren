// 업무 분류는 서버가 연결한 전달 건을 따른다. 인용문에 포함된 말머리는 발신 증거가 아니다.
const question=r=>typeof r.ask==='string'?r.ask:r.ask?.q||'';
const clean=s=>String(s||'').trim().replace(/\s+/g,' ');
const reference=r=>r.re||r.msgV1?.re||/^\[부탁 ([a-f0-9]{8})\]/i.exec(r.result)?.[1];
const sameRef=(a,b)=>typeof a==='string'&&typeof b==='string'&&(a===b||a.length===8&&b.startsWith(a)||b.length===8&&a.startsWith(b));

export function reportOrder(r,orders){
 const ref=reference(r);
 return ref&&orders.find(m=>m.source==='work'&&m.state==='sent'&&m.at<=r.at&&sameRef(m.requestId,ref));
}

export function talkItems({messages=[],orders=[],local=[],reports=[]}){
 const pending=local.filter(l=>!orders.some(m=>l.id?m.id===l.id:m.source==='human'&&m.at>=l.at-2000&&m.text===l.text));
 const outgoing=[...orders,...pending.map(m=>({state:'posting',...m,source:'human'}))];
 const byId=new Map(orders.map(m=>[m.id,m]));
 const rows=[];
 const echoes=new Set(),results=new Set(),replies=new Map();
 const inputs=messages.filter(h=>h.role==='user'&&h.at).map(h=>h.at);
 const separate=(a,b)=>inputs.some(t=>t>Math.min(a,b)&&t<=Math.max(a,b));
 let time=0;
 for(const [k,h] of messages.entries()){
  const input=h.role==='user';
  const order=h.deliveryId&&byId.get(h.deliveryId);
  if(input&&!h.deliveryId&&h.source!=='work'&&h.at&&!h.files?.length&&
     pending.some(m=>m.id&&m.text===h.text&&Math.abs(m.at-h.at)<60000))continue;
  time=h.at??order?.at??(time?time+1:Date.now()-86400000);
  const work=h.source==='work';
  if(!input&&work&&order?.resultId&&!h.partial&&!h.files?.length){
   const answer=JSON.stringify([order.resultId,h.text]);
   if(replies.has(answer)&&replies.get(answer)!==order.id)continue;
   replies.set(answer,order.id);
  }
  if(input&&order){
   // 내부용 우체통 표시는 짧게 잘려 있으므로 공개 기록이 있으면 그쪽을 사용한다.
   if(!work&&!h.files?.length)continue;
   echoes.add(order);
   if(order.resultId&&results.has(order.resultId))continue;
   if(order.resultId)results.add(order.resultId);
  }
  rows.push({t:'h',at:time,h,k:h.id??k,work});
 }
 for(const m of outgoing){
  if(echoes.has(m))continue;
  if(m.resultId&&m.state==='sent'){
   if(results.has(m.resultId))continue;
   results.add(m.resultId);
  }
  rows.push({t:'me',at:m.at,m,work:m.source==='work'});
 }
 const distinct=new Map();
 for(const report of reports){
  const r={...report,ask:question(report)};
  const ref=reference(r);
  const order=reportOrder(r,orders);
  const work=!!order;
  if(work)r.result=r.result.replace(/^\[부탁 [a-f0-9]{8}\]\s*/i,'');
  const fingerprint=JSON.stringify([work,order?.requestId||ref,r.result,ref?null:r.why||'',r.ask,r.msgV1?.ev,r.unk,r.badge]);
  const prev=distinct.get(fingerprint);
  const newTurn=prev&&rows.some(x=>x.at>prev.at&&x.at<=r.at&&(x.t==='me'||x.h?.role==='user'));
  if(prev&&(ref||(!newTurn&&Math.abs(r.at-prev.at)<60000))){
   if(r.why&&!prev.reasons.includes(r.why))prev.reasons.push(r.why);
   prev.times.push(r.at);
   prev.at=r.at;prev.r=r;continue;
  }
  const entry={t:'r',at:r.at,r,work,ref,times:[r.at],reasons:r.why?[r.why]:[],deliveryId:order?.id};
  distinct.set(fingerprint,entry);
  rows.push(entry);
 }
 // 답 본문이 보고와 일치할 때만 한 번 짝짓는다. 다른 대화 차례나 진행 중인 문장은 건드리지 않는다.
 const paired=new Set();
 for(const x of rows.filter(x=>x.t==='r')){
  const text=clean(x.r.result);
  if(!text)continue;
  const forms=new Set([text]);
  if(x.work)forms.add(clean('[부탁 '+x.ref.slice(0,8)+'] '+text));
  for(const at of x.times){
   const match=rows.findLast(y=>y.t==='h'&&y.h.role==='assistant'&&y.h.lane!=='direct'&&y.h.source!=='human'&&y.work===x.work&&
    !y.h.partial&&!y.h.files?.length&&!paired.has(y)&&y.h.at&&Math.abs(y.at-at)<60000&&
    (!x.work||x.deliveryId===y.h.deliveryId)&&!separate(y.at,at)&&
    forms.has(clean(y.h.text)));
   if(match)paired.add(match);
  }
 }
 const visible=rows.filter(x=>!paired.has(x)).sort((a,b)=>a.at-b.at);
 return {items:visible.filter(x=>!x.work),work:visible.filter(x=>x.work)};
}
