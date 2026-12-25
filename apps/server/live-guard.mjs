// 실시간 전송의 한 단계가 끝나지 않아도 다음 갱신이 막히지 않게, 단계마다 기다리는 시간을 제한한다.
export function createStageGuard({onTimeout=()=>{},defaultMs=8000}={}){
 return function stage(name,work,ms=defaultMs){
  let timer;
  const limit=new Promise((_,reject)=>{timer=setTimeout(()=>{try{onTimeout(name,ms);}catch{}reject(Object.assign(Error('실시간 '+name+' 단계 '+ms+'ms 초과'),{code:'STAGE_TIMEOUT',stage:name}));},ms);timer.unref?.();});
  // 늦게 실패해도 처리되지 않은 오류로 서버가 꺼지지 않도록 한쪽 결과를 항상 소비한다.
  const run=Promise.resolve().then(work);run.catch(()=>{});
  return Promise.race([run,limit]).finally(()=>clearTimeout(timer));
 };
}
