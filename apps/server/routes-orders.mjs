import {orderMode} from './session-work.mjs';
import {PRESETS} from './team-context.mjs';

export function createOrdersRoutes({json,readJsonBody,reportMarks,sessionWork,outbox,isAllowedVillager=null}){
 // 첫 입력 기준의 짧은 묶음 시간. 뒤에 입력이 이어져도 마감은 연장하지 않는다.
 const pending=new Set();
 function dispatch(key){
  if(pending.has(key))return;
  pending.add(key);
  setTimeout(()=>{pending.delete(key);outbox.tick(key).catch(()=>{});},180).unref();
 }
 return async function handleOrders({req,res,pathname,office,sameOriginWrite}){
   if(pathname==='/api/report-marks'&&req.method==='GET'){
    if(!office||req.headers['x-sigren-read']!=='report-marks'||req.headers['sec-fetch-site']!=='same-origin')return json(res,{error:'forbidden'},403);
    return json(res,await reportMarks.snapshot());
   }
   if(pathname==='/api/report-marks'&&req.method==='POST'){
    if(!office||!sameOriginWrite()||req.headers['x-sigren-action']!=='report-marks')return json(res,{error:'forbidden'},403);
    const parsed=await readJsonBody(req,16384);if(parsed.error)return json(res,{error:'invalid'},parsed.error);
    const result=await reportMarks.update(parsed.body,req.headers['x-sigren-req-id']);
    return json(res,result,result.error?400:200);
   }
   if(pathname==='/api/session/order'&&req.method==='POST'){
    if(!office||!sameOriginWrite()||req.headers['x-sigren-action']!=='session-order')return json(res,{error:'forbidden'},403);
    const parsed=await readJsonBody(req,16000);if(parsed.error)return json(res,{error:'invalid'},parsed.error);
    const {provider,id}=parsed.body||{};const preset=parsed.body?.preset?PRESETS.find(p=>p.id===parsed.body.preset):null;
    if(parsed.body?.preset&&!preset)return json(res,{status:'invalid'},400);
    const text=preset?preset.text:String(parsed.body?.text||'').trim();
    if(!text||text.length>4000||provider!=='villager'||typeof id!=='string'||!/^[A-Za-z0-9_-]{6,100}$/.test(id))return json(res,{status:'invalid'},400);
    if(isAllowedVillager&&!isAllowedVillager(id))return json(res,{error:'forbidden',status:'forbidden'},403);
    const key=`${provider}:${id}`;let mode=parsed.body?.mode;
    if(mode!==undefined&&!['now','hold'].includes(mode))return json(res,{status:'invalid'},400);
    if(!preset)mode??='now';
    const current=mode==='now'?{}:sessionWork.turn(key);
    // 프리셋만 기존 대기 규칙을 유지한다.
    mode=orderMode(mode,outbox.list(key).some(m=>m.state==='waiting'&&m.mode==='hold'),current);
    const turn=mode==='hold'?current.turnId:undefined;
    const reqId=typeof parsed.body?.clientReqId==='string'&&/^[\w-]{8,80}$/.test(parsed.body.clientReqId)?parsed.body.clientReqId:undefined;
    // 화면은 바로 돌려보내고, 전달은 우체통이 뒤에서 한다 (탭을 닫아도 감)
    const holdChoice=!preset&&mode==='hold'&&parsed.body.holdChoice==='button'?'button':'unknown';
    const m=await outbox.add({key,mode,holdChoice,direct:!preset&&mode==='now',turn,reqId,text,villager:{kind:'instruction',from:'human',title:preset?.label},preset:preset?.id,label:preset?`「${preset.label}」 부탁`:null});
    if(m.direct)dispatch(key);else setImmediate(()=>outbox.tick(key).catch(()=>{}));
    return json(res,{status:'posted',outboxId:m.id,mode:m.mode||null});
   }
   if(['/api/session/order/now','/api/session/order/cancel'].includes(pathname)&&req.method==='POST'){
    if(!office||!sameOriginWrite()||req.headers['x-sigren-action']!=='session-order')return json(res,{error:'forbidden'},403);
    const parsed=await readJsonBody(req,2000);if(parsed.error)return json(res,{error:'invalid'},parsed.error);
    const mid=String(parsed.body?.id||'');
    if(pathname.endsWith('/cancel')){const m=await outbox.cancel(mid);return json(res,m?{ok:true,text:m.label||m.text}:{ok:false,error:'sent'});}
    const ok=await outbox.sendNow(mid);if(ok)setImmediate(()=>outbox.tick().catch(()=>{}));
    return json(res,{ok,...(ok?{}:{error:'sent'})});
   }
   if(pathname==='/api/session/order/retry'&&req.method==='POST'){
    if(!office||!sameOriginWrite()||req.headers['x-sigren-action']!=='session-order')return json(res,{error:'forbidden'},403);
    const parsed=await readJsonBody(req,2000);if(parsed.error)return json(res,{error:'invalid'},parsed.error);
    const ok=await outbox.retry(String(parsed.body?.id||''));if(ok)setImmediate(()=>outbox.tick().catch(()=>{}));
    return json(res,{ok});
   }
  return false;
 };
}
