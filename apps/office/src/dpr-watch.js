export function watchDpr(win,onChange){
  if(!win)return ()=>{};
  let mq=null,dead=false;
  const fire=()=>{if(!dead)onChange();};
  const onMq=()=>{fire();link();};
  function link(){
    if(mq){mq.removeEventListener?.('change',onMq);mq.removeListener?.(onMq);}
    mq=win.matchMedia?.(`(resolution: ${win.devicePixelRatio||1}dppx)`)||null;
    if(mq){if(mq.addEventListener)mq.addEventListener('change',onMq);else mq.addListener?.(onMq);}
  }
  link();
  win.addEventListener('resize',fire);
  return ()=>{dead=true;win.removeEventListener('resize',fire);if(mq){mq.removeEventListener?.('change',onMq);mq.removeListener?.(onMq);}mq=null;};
}
