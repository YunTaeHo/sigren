export function elapsed(ms){
  const s=Math.max(0,Math.floor((ms||0)/1000));
  if(s<60)return `${s}초`;
  const m=Math.floor(s/60);
  return m<60?`${m}분 ${s%60}초`:`${Math.floor(m/60)}시간 ${m%60}분`;
}
export function workHead({steps=[],plan=[]}){
  const step=steps.findLast(x=>x.state==='running'),todo=plan.find(x=>x.state==='running');
  return {
    title:step?.title||todo?.title||'다음 단계 생각하는 중',
    count:plan.length?`${plan.filter(x=>x.state==='done').length}/${plan.length}`:'',
  };
}
// 기다리는 말은 대화 기록과 섞지 않는다. 화면 반영이 늦는 짧은 동안만 방금 맡긴 말을 대신 보여 준다.
export function splitHeld(orders,local,now=Date.now()){
  const isHeld=m=>m.state==='waiting'&&m.source==='human';
  const rank=m=>Number.isInteger(m.queuePosition)&&m.queuePosition>0?m.queuePosition:Infinity;
  const waiting=orders.filter(isHeld).sort((a,b)=>rank(a)-rank(b));
  const known=new Set(orders.map(m=>m.id));
  return {
    held:[...waiting,...local.filter(m=>m.held&&m.id&&!known.has(m.id)&&now-m.at<15000)],
    orders:orders.filter(m=>!isHeld(m)),
    local:local.filter(m=>!m.held&&!waiting.some(row=>m.id?row.id===m.id:row.at>=m.at-2000&&row.text===m.text)),
  };
}
export const holdNote=error=>error==='sent'?'이미 전달돼서 바꿀 수 없어요.':'처리하지 못했어요. 잠시 뒤 다시 해 주세요.';
