const ID_TTL=120e3,TIMEOUT=20e3;
const listeners=new Set();
const state={live:'connecting',online:typeof navigator==='undefined'?true:navigator.onLine!==false,last:null,sending:0};
const emit=()=>{for(const f of listeners)f(state);};
export const netState=()=>state;
export function subscribeNet(f){listeners.add(f);return ()=>listeners.delete(f);}
export function setLiveConn(c){if(state.live!==c){state.live=c;emit();}}
function setLast(kind,text){state.last={kind,text,at:Date.now()};emit();}
export const clearNotice=()=>{state.last=null;emit();};
const ID_IN_BODY=['/api/session/order'];

// 주소+내용의 짧은 해시(번호표 열쇠로만 씀)
export function hashKey(s){let h=2166136261>>>0;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)>>>0;}return h.toString(36)+':'+s.length;}
const ids=new Map();const inflight=new Map();
const newId=()=>(globalThis.crypto?.randomUUID?.()||`${Date.now().toString(36)}-${Math.random().toString(36).slice(2,10)}`);
export function reqIdFor(key,now=Date.now()){for(const [k,v] of ids)if(now-v.at>ID_TTL)ids.delete(k);const o=ids.get(key);if(o)return o.id;const id=newId();ids.set(key,{id,at:now});return id;}

const jsonRes=(status,body)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}});
const headerOf=(h,name)=>{if(!h)return '';if(typeof h.get==='function')return h.get(name)||'';const k=Object.keys(h).find(x=>x.toLowerCase()===name);return k?h[k]:'';};

export function makeFetch(base,{now=()=>Date.now(),timeout=TIMEOUT}={}){
  return async function sigrenFetch(input,init={}){
    const url=typeof input==='string'?input:input?.url||'';
    const method=String(init.method||input?.method||'GET').toUpperCase();
    const path=url.replace(/^https?:\/\/[^/]+/,'');
    if(method==='GET'||!path.startsWith('/api/'))return base(input,init);
    if(state.online===false||state.live==='offline'){setLast('fail','연결이 끊겨 보내지 않았어요 · 다시 연결되면 다시 눌러 주세요');return jsonRes(503,{error:'offline',why:'연결 끊김'});}
    const body=typeof init.body==='string'?init.body:'';
    const key=hashKey(method+' '+path+' '+body);
    if(inflight.has(key))return (await inflight.get(key)).clone();
    const id=reqIdFor(key,now());
    const headers=new Headers(init.headers||{});headers.set('x-sigren-req-id',id);
    let sendBody=init.body;
    if(ID_IN_BODY.includes(path.split('?')[0])&&body){try{const j=JSON.parse(body);if(j&&typeof j==='object'&&!Array.isArray(j)&&!j.clientReqId)sendBody=JSON.stringify({...j,clientReqId:id});}catch{}}
    const ctl=typeof AbortController!=='undefined'?new AbortController():null;
    const timer=ctl?setTimeout(()=>ctl.abort(),timeout):null;
    state.sending++;emit();
    const p=(async()=>{
      try{
        const r=await base(input,{...init,headers,body:sendBody,signal:init.signal||ctl?.signal});
        if(r.status<500)ids.delete(key);
        else if([502,503,504].includes(r.status))setLast('fail','맥이 응답하지 않아요 · 다시 연결되면 결과를 확인하고 다시 눌러 주세요');
        else setLast('fail',`맥에서 처리하지 못했어요(오류 ${r.status}) · 잠시 뒤 다시 눌러 주세요`);// 서버가 답했으면 이 번호표는 끝(다음 같은 말은 새 요청)
        if(r.ok&&state.last?.kind==='fail')clearNotice();
        return r;
      }catch(e){
        const timedOut=e?.name==='AbortError';
        setLast('fail',timedOut?'응답이 없어요 · 갔을 수도 있으니 결과를 확인한 뒤 다시 눌러 주세요':'전해졌는지 확인하지 못했어요 · 결과를 보고 다시 눌러 주세요');
        return jsonRes(timedOut?504:503,{error:timedOut?'timeout':'network',maybeSent:timedOut});
      }finally{if(timer)clearTimeout(timer);state.sending=Math.max(0,state.sending-1);emit();}
    })();
    inflight.set(key,p);
    try{return (await p).clone();}finally{inflight.delete(key);}
  };
}

// 화면이 뜰 때 한 번: fetch를 감싸고, 온라인/오프라인을 지켜본다
let installed=false;
export function installNet(){
  if(installed||typeof window==='undefined')return;installed=true;
  const base=window.fetch.bind(window);window.fetch=makeFetch(base);
  const on=()=>{state.online=true;emit();window.dispatchEvent(new Event('sigren-reconnect'));};
  const off=()=>{state.online=false;emit();};
  window.addEventListener('online',on);window.addEventListener('offline',off);
}
// 시험용: 상태 직접 바꾸기(화면에서는 쓰지 않음)
export function _setNetForTest(p){Object.assign(state,p);emit();}
