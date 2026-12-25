export function createSystemRoutes({json,cameraLog,readJsonBody,healthPayload}){
  return async function handleSystem({req,res,pathname,office,access,sameOriginWrite}){
    if(pathname==='/api/health'&&req.method==='GET')return json(res,await healthPayload(access.mode));
    if(pathname!=='/api/camera-events')return false;
    if(req.method==='GET'&&access.mode==='local'&&req.headers['x-sigren-read']==='camera-events'){
      return json(res,{items:cameraLog.list()});
    }
    if(req.method!=='POST'||!office||!sameOriginWrite()||req.headers['x-sigren-action']!=='camera-events'){
      return json(res,{error:'forbidden'},403);
    }
    const parsed=await readJsonBody(req,256);
    if(parsed.error||!cameraLog.add(parsed.body))return json(res,{error:'invalid'},parsed.error||400);
    return json(res,{ok:true});
  };
}
