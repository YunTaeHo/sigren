import {useEffect,useRef,useState} from 'react';
import {applyLivePatch} from '../../../shared/protocol/msg-v1.js';
import {setLiveConn} from './net.js';
import {liveUrl,runWhileVisible} from './visible-stream.js';

// 시그렌 실시간 스트림(/api/live, SSE). 섹션 patch 병합 + bootId/seq 공백 시 full 재요청.
export function useLive(){
  const [snap,setSnap]=useState(null);
  const [conn,setConnRaw]=useState('connecting');
  const setConn=c=>{setConnRaw(c);setLiveConn(c);};
  const [lastAt,setLastAt]=useState(0);
  const stateRef=useRef(null);
  useEffect(()=>runWhileVisible(()=>{
    let es=null;let closed=false;let reopenTimer=null;
    let lastData=Date.now();const markData=()=>{lastData=Date.now();};
    const connect=(forceFull=false)=>{
      if(closed)return;
      if(es){try{es.close();}catch{}}
      es=new EventSource(liveUrl(stateRef.current,forceFull));
      es.onopen=()=>setConn('live');
      const apply=(type,raw)=>{
        try{
          const d=JSON.parse(raw);
          const next=applyLivePatch(stateRef.current,type,d);
          if(next?.needFull){
            setConn('reconnecting');
            es.close();
            if(!reopenTimer)reopenTimer=setTimeout(()=>{reopenTimer=null;connect(true);},100);
            return;
          }
          stateRef.current=next;markData();
          setSnap({at:Date.now(),...next.data});
          setLastAt(Date.now());
          setConn('live');
        }catch{}
      };
      es.addEventListener('full',e=>apply('full',e.data));
      es.addEventListener('patch',e=>apply('patch',e.data));
      es.onmessage=e=>{try{const d=JSON.parse(e.data);setSnap(d);setLastAt(Date.now());setConn('live');}catch{}};
      es.onerror=()=>setConn('reconnecting');
    };
    if(stateRef.current)setConn('reconnecting');
    connect(false);
    const force=()=>{if(closed)return;setConn('reconnecting');connect(true);};
    const wd=setInterval(()=>{if(closed)return;if(Date.now()-lastData>30e3){lastData=Date.now();setConn('reconnecting');connect(true);}},5e3);
    window.addEventListener('sigren-reconnect',force);
    return ()=>{
      closed=true;
      clearInterval(wd);
      if(reopenTimer)clearTimeout(reopenTimer);
      if(es)es.close();
      window.removeEventListener('sigren-reconnect',force);
    };
  }),[]);
  return {snap,conn,lastAt};
}

export function useNow(ms=1000){
  const [now,setNow]=useState(Date.now());
  useEffect(()=>{
    const tick=()=>setNow(Date.now());
    let t=document.hidden?null:setInterval(tick,ms);
    const onVis=()=>{
      if(document.hidden){if(t){clearInterval(t);t=null;}}
      else{tick();if(!t)t=setInterval(tick,ms);}
    };
    document.addEventListener('visibilitychange',onVis);
    return ()=>{if(t)clearInterval(t);document.removeEventListener('visibilitychange',onVis);};
  },[ms]);
  return now;
}

export function usePageVisible(){
  const [vis,setVis]=useState(()=>typeof document==='undefined'?!0:!document.hidden);
  useEffect(()=>{
    const onVis=()=>setVis(!document.hidden);
    document.addEventListener('visibilitychange',onVis);
    return ()=>document.removeEventListener('visibilitychange',onVis);
  },[]);
  return vis;
}

export function useVisibleInterval(fn,ms,enabled=true){
  const fnRef=useRef(fn);
  fnRef.current=fn;
  useEffect(()=>{
    if(!enabled)return;
    let t=null;
    const start=()=>{if(!t)t=setInterval(()=>fnRef.current(),ms);};
    const stop=()=>{if(t){clearInterval(t);t=null;}};
    const onVis=()=>{if(document.hidden)stop();else{fnRef.current();start();}};
    if(!document.hidden){fnRef.current();start();}
    document.addEventListener('visibilitychange',onVis);
    return ()=>{stop();document.removeEventListener('visibilitychange',onVis);};
  },[ms,enabled]);
}

export function useIsMobile(){
  const q='(max-width: 820px), (pointer: coarse)';
  const [m,setM]=useState(()=>typeof window!=='undefined'&&window.matchMedia(q).matches);
  useEffect(()=>{const mq=window.matchMedia(q);const f=()=>setM(mq.matches);mq.addEventListener('change',f);return ()=>mq.removeEventListener('change',f);},[]);
  return m;
}

const postJson=(url,action,body)=>fetch(url,{method:'POST',headers:{'content-type':'application/json','x-sigren-action':action},body:JSON.stringify(body),cache:'no-store'})
  .then(async r=>({ok:r.ok,...await r.json().catch(()=>({}))})).catch(()=>({ok:false,error:'연결'}));
export const orderSessionAction=(provider,id,text,mode,holdChoice)=>postJson('/api/session/order','session-order',{
  provider,id,text,...(mode?{mode}:{}),...(mode==='hold'&&holdChoice==='button'?{holdChoice}:{})
});
export const orderNowAction=id=>postJson('/api/session/order/now','session-order',{id});
export const cancelOrderAction=id=>postJson('/api/session/order/cancel','session-order',{id});
export const sessionWork=key=>fetch('/api/session/work?key='+encodeURIComponent(key),{headers:{'x-sigren-read':'session-work'},cache:'no-store',signal:AbortSignal.timeout(6000)})
  .then(async r=>{const d=await r.json();if(!r.ok||d.error)throw Error();return d;}).catch(()=>({running:false,error:'unavailable'}));
export const retryOrderAction=id=>postJson('/api/session/order/retry','session-order',{id});
export const presetSessionAction=(provider,id,preset)=>postJson('/api/session/order','session-order',{provider,id,preset});
