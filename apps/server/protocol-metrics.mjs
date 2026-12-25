import {RULES_VER} from '../../shared/protocol/dict-v1.js';

// 프로세스 시작 이후 경로별 성공 요청 기준. 거절 건은 상태와 응답 크기만 개별 집계한다.
export function createProtocolMetrics(){
 const totals=new Map();
 return (route,rv,version,status,bytes)=>{
  const current=rv===RULES_VER,v1=version===1;
  const sum=totals.get(route)??{count:0,current:0,v1:0,bytes:0};
  if(status>=200&&status<300){
   sum.count++;
   sum.current+=Number(current);
   sum.v1+=Number(v1);
   sum.bytes+=bytes;
   totals.set(route,sum);
  }
  const pct=n=>sum.count?Math.round(1000*n/sum.count)/10:null;
  return {route,status,bytes,rv:!rv?'missing':current?'current':'stale',
   accepted:sum.count,totalBytes:sum.bytes,rvPct:pct(sum.current),
   ...(route==='context'?{}:{msgV1:v1,msgV1Pct:pct(sum.v1)})};
 };
}
