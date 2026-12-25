export function runWhileVisible(start,page=document){
  let stop=null;
  const finish=()=>{
    stop?.();
    stop=null;
  };
  const follow=()=>{
    if(page.hidden)finish();
    else stop??=start();
  };
  follow();
  page.addEventListener('visibilitychange',follow);
  return ()=>{
    page.removeEventListener('visibilitychange',follow);
    finish();
  };
}

export function liveUrl(state,wantsFull){
  const url='/api/live?reports=delta';
  if(wantsFull)return `${url}&full=1`;
  if(!state?.bootId||!Number.isInteger(state.seq))return url;
  return `${url}&after=${encodeURIComponent(`${state.bootId}:${state.seq}`)}`;
}
