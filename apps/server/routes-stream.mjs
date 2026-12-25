import {readConversation} from './villager-conversation.mjs';

export function createStreamRoutes({json,targets,validId,watches,live,sseWrite,livePush,isAllowedVillager=null}){
 return async function handleStream({req,res,pathname,parsedUrl,office}){
   if(pathname==='/api/villager-conversation'){
    res.setHeader('Cross-Origin-Resource-Policy','same-origin');
    if(req.headers['sec-fetch-site']!=='same-origin')return json(res,{error:'origin'},403);
    try{
     const params=[...parsedUrl.searchParams];
     const sessionParams=parsedUrl.searchParams.getAll('session');
     const target=sessionParams.length?sessionParams[0]:targets.villager;
     if(sessionParams.length>1||!validId(target))return json(res,{error:'invalid-session'},400);
     if(isAllowedVillager&&!isAllowedVillager(target))return json(res,{error:'forbidden'},403);
     if(req.headers['x-sigren-read']!=='villager-conversation')return json(res,{error:'origin'},403);
     const cursor=params.filter(([key])=>key!=='session');
     if(cursor.length>1||cursor.some(([k,v])=>!['before','after'].includes(k)||!/^\d{1,12}$/.test(v)))return json(res,{error:'invalid-cursor'},400);
     const [key,value]=cursor[0]??[];
     const r=readConversation(target,key?{[key]:Number(value)}:{});
     return r?json(res,r):json(res,{error:'unavailable'},404);
    }catch{return json(res,{error:'unavailable'},503);}
   }

   if(pathname==='/api/session/schedule'&&req.method==='GET'){
    if(!office||req.headers['x-sigren-read']!=='session-schedule'||req.headers['sec-fetch-site']!=='same-origin')return json(res,{error:'forbidden'},403);
    const key=String(parsedUrl.searchParams.get('key')||'');const m=/^villager:(.+)$/.exec(key);if(!m||!validId(m[1]))return json(res,{error:'invalid'},400);
    if(isAllowedVillager&&!isAllowedVillager(m[1]))return json(res,{error:'forbidden'},403);
    const wl=await watches.all().catch(()=>null);
    const mine=(wl||[]).filter(w=>(w.key===key||w.target===key||w.to===key)&&w.state!=='done'&&w.state!=='expired'&&!(w.until&&+w.until<Date.now())).slice(-12).map(w=>({id:String(w.id).slice(0,8),kind:w.kind,asker:w.key,target:w.target||w.to||null,text:String(w.text||w.note||'').replace(/\s+/g,' ').slice(0,90),state:w.state,until:w.until?+w.until:null}));
    return json(res,{watches:wl?mine:null});
   }
   if(pathname==='/api/live'&&req.method==='GET'){
    if(!office)return json(res,{error:'forbidden'},403);
    res.writeHead(200,{'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-store','Connection':'keep-alive','X-Accel-Buffering':'no'});
    res.write('retry: 2000\n\n');
    const wantFull=parsedUrl.searchParams.get('full')==='1';
    const lastId=String(req.headers['last-event-id']||parsedUrl.searchParams.get('after')||'');
    res.reportDelta=parsedUrl.searchParams.get('reports')==='delta';
    live.clients.add(res);
    if(res.reportDelta&&!wantFull&&lastId&&lastId.startsWith(live.bootId+':')){
     const afterSeq=Number(lastId.slice(live.bootId.length+1));
     const missed=Number.isInteger(afterSeq)?live.patchRing.filter(p=>p.seq>afterSeq):[];
     const oldest=live.patchRing[0]?.seq??(live.seq+1);
     if(afterSeq===live.seq){sseWrite(res,': ping\n\n');}
     else if(afterSeq>=oldest-1&&missed.length){for(const p of missed)sseWrite(res,p.frame);}
     else if(live.lastBody){sseWrite(res,`id: ${live.bootId}:${live.seq}\nevent: full\ndata: ${live.lastBody}\n\n`);}
     else livePush();
    }else if(live.lastBody){
     sseWrite(res,`id: ${live.bootId}:${live.seq}\nevent: full\ndata: ${live.lastBody}\n\n`);
     if(Date.now()-live.lastAt>5000)setImmediate(()=>livePush());
    }else livePush();
    if(live.clients.size&&!live.timer){live.timer=setInterval(livePush,2000);live.timer.unref?.();}
    req.on('close',()=>{live.clients.delete(res);if(!live.clients.size&&live.timer){clearInterval(live.timer);live.timer=null;}});
    return;
   }
  return false;
 };
}
