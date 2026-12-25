export function trackActivity(state,working,sent){
  const now=Date.now();
  if(sent!==state.sent)state.until=now+30000;
  if(state.working&&!working)state.until=Math.max(state.until,now+15000);
  state.working=working;state.sent=sent;
}

// 한 대화의 최신 조회만 담당한다. 이전 페이지 요청은 별도 커서를 사용한다.
export function watchRecent(key,activity,onData,onError){
  const url='/api/session/recent?key='+encodeURIComponent(key)+'&live=1';
  let timer,current,stopped=false,failures=0,wake=false;
  let lastPartial,changedAt=0;
  const schedule=ms=>{clearTimeout(timer);timer=setTimeout(read,ms);};
  async function read(){
    if(stopped||current||document.hidden)return;
    const request=new AbortController();
    current=request;
    const timeout=setTimeout(()=>request.abort(),6000);
    const started=Date.now();
    try{
      const response=await fetch(url,{headers:{'x-sigren-read':'session-recent'},signal:request.signal,cache:'no-store'});
      if(!response.ok)throw Error();
      const data=await response.json();
      if(request.signal.aborted||data?.error||!Array.isArray(data?.messages))throw Error();
      if(stopped||document.hidden)return;
      failures=0;
      const reply=data.messages.findLast(m=>m.role==='assistant'&&m.lane!=='work'&&m.lane!=='report');
      const partial=reply?.partial?reply:null;
      if(partial&&(partial.id!==lastPartial?.id||partial.text!==lastPartial?.text))changedAt=Date.now();
      lastPartial=partial;
      onData(data);
    }catch{
      if(stopped||document.hidden)return;
      failures++;
      onError();
    }finally{
      clearTimeout(timeout);current=null;
      if(!stopped&&!document.hidden){
        // 미완 답이 계속 그대로면 느린 최신 조회로 전환한다. 실패해도 일반 캐시로 돌아가지 않는다.
        const now=Date.now();
        const fast=activity.working||now<activity.until||(lastPartial&&now-changedAt<30000);
        const delay=failures?Math.min(10000,1000*2**Math.min(4,failures-1)):fast?Math.max(250,1000-(now-started)):5000;
        schedule(wake?250:delay);wake=false;
      }
    }
  }
  function refresh(){
    if(stopped||document.hidden)return;
    if(current)wake=true;
    else schedule(0);
  }
  function stop(){stopped=true;clearTimeout(timer);current?.abort();}
  read();
  return {refresh,stop};
}
