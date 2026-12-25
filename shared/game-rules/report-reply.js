export function reportReply(r){
  if(!Number.isSafeInteger(r?.at)||r.at<=0||typeof r.result!=='string')return null;
  const line=r.result.replace(/^\[(부탁|약속) [0-9a-f]{6,8}\]\s*/i,'').replace(/\s+/g,' ').trim();
  const title=Array.from(line).slice(0,100).join('');
  const date=new Date(r.at+9*3600000);
  if(!title||!Number.isFinite(date.valueOf()))return null;
  return {at:r.at,title:title+(line===title?'':'…'),time:date.toISOString().slice(0,19).replace('T',' ')};
}

export const replyMark=reply=>`[보고에 답장 · ${reply.time}] 「${reply.title}」`;

export function withReport(reply,text){
  return reply?`${replyMark(reply)}\n${text}`:text;
}
