// 커서는 해석하지 않는다. 최근 응답과 과거 페이지가 겹치면 최근의 동일 ID가 우선이다.
export function mergeMessages(older,recent){
  const rows=new Map();
  for(const m of [...older,...recent]){
    if(!m||!['assistant','user'].includes(m.role))continue;
    rows.set(m.id??Symbol(),m);
  }
  return [...rows.values()].sort((a,b)=>{
    if(a.at!==b.at&&a.at!=null&&b.at!=null)return a.at-b.at;
    return a.seq!=null&&b.seq!=null?a.seq-b.seq||(a.seqIndex??0)-(b.seqIndex??0):0;
  });
}
export function recentPage(prev,data){
  const messages=mergeMessages(prev?.paged?prev.messages:[],data.messages);
  const nextBefore=prev?.paged?prev.nextBefore:data.nextBefore??null;
  if(prev&&!prev.error&&prev.nextBefore===nextBefore&&JSON.stringify(prev.messages)===JSON.stringify(messages))return prev;
  return {messages,nextBefore,paged:!!prev?.paged};
}
export function olderPage(prev,data,cursor){
  return {messages:mergeMessages(data.messages,prev?.messages||[]),paged:true,
    nextBefore:data.nextBefore&&data.nextBefore!==cursor?data.nextBefore:null};
}
