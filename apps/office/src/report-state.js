import {useSyncExternalStore} from 'react';

export const DAYS=3;
export const restoreCandidate=(marks,legacy,id)=>legacy?.[id]===true&&!Object.hasOwn(marks,id);
export const reportId=(key,at)=>`${key}@${Math.round(at)}`;
const url='/api/report-marks';
const subs=new Set();
let state={marks:null,legacy:{},err:''};
const snapshot=()=>state;
function publish(next){
  state=next;
  for(const f of subs)f();
}
function legacyRows(){
  const rows=[];
  try{
    const data=JSON.parse(localStorage.getItem('seen-reports')||'{}');
    for(const [key,at] of Object.entries(data)){
      if(/^[a-zA-Z0-9_:.-]{1,120}$/.test(key)&&Number.isSafeInteger(at)&&at>0)rows.push({kind:'seen',key,at});
    }
  }catch{}
  return rows;
}
async function post(body){
  const res=await fetch(url,{method:'POST',headers:{'content-type':'application/json','x-sigren-action':'report-marks'},body:JSON.stringify(body)});
  if(!res.ok)throw Error('save');
  const result=await res.json();
  if(!result.ok)throw Error('save');
  // 저장이 확인된 항목은 후속 전체 조회가 끊겨도 즉시 반영한다.
  if(state.marks&&result.marks){
    const marks={...state.marks},legacy={...state.legacy};
    for(const [id,m] of Object.entries(result.marks)){
      if(m.read||m.later)marks[id]=m;
      else delete marks[id];
      delete legacy[id];
    }
    publish({...state,marks,legacy,err:''});
  }
}
async function batches(rows,send){
  for(let i=0;i<rows.length;i+=50)await send(rows.slice(i,i+50));
}
// 원본은 남겨 둔다. 실패한 이관은 다음 조회에서 재시도하고, 조회와 변경 응답은 순서대로 적용한다.
let migrated=false,queue=Promise.resolve(),timer;
function sync(write){
  queue=queue.then(async()=>{
    let err='';
    try{
      if(write)await write();
      if(!migrated){
        await batches(legacyRows(),migrate=>post({migrate}));
        migrated=true;
      }
    }catch{err='저장 못 함 · 연결을 확인하고 다시 눌러 주세요';}
    try{
      const res=await fetch(url,{headers:{'x-sigren-read':'report-marks'},cache:'no-store',signal:AbortSignal.timeout(10000)});
      if(!res.ok)throw Error('load');
      const next=await res.json();
      if(!next.marks)throw Error('load');
      publish({...state,...next,err});
    }catch{
      publish({...state,err:err||'확인 상태를 불러오지 못했어요'});
      return false;
    }
    return !err;
  });
  return queue;
}
function refresh(){if(!document.hidden)sync();}
function subscribe(f){
  subs.add(f);
  if(subs.size===1){
    refresh();
    timer=setInterval(refresh,10000);
    document.addEventListener('visibilitychange',refresh);
    window.addEventListener('online',refresh);
  }
  return ()=>{
    subs.delete(f);
    if(!subs.size){
      clearInterval(timer);
      document.removeEventListener('visibilitychange',refresh);
      window.removeEventListener('online',refresh);
    }
  };
}
export const useReportMarks=()=>useSyncExternalStore(subscribe,snapshot,snapshot);
export const setMarks=(ids,patch)=>sync(()=>batches([...new Set(ids)],ids=>post({ids,...patch})));
