export const explainedStatus=status=>status>=500?409:status;

export function createOnboardingRoutes({json,readJsonBody,onboarding,toolCheck,chooseConnection=async()=>({ok:false,error:'invalid',status:400})}){
  const actions={
    '/api/onboarding/task':body=>onboarding.startTask(String(body?.id||'')),
    '/api/onboarding/mark':body=>onboarding.mark(String(body?.change||'')),
    '/api/onboarding/connection':body=>chooseConnection(String(body?.engine||'')),
  };

  async function answer({req,res,pathname,office,sameOriginWrite}){
    if(!office)return json(res,{error:'forbidden'},403);
    if(req.method==='GET'){
      if(pathname==='/api/onboarding')return json(res,await onboarding.state());
      if(pathname==='/api/onboarding/tools')return json(res,await toolCheck.check());
    }
    const action=actions[pathname];
    if(!action)return json(res,{error:'not_found'},404);
    if(req.method!=='POST')return json(res,{error:'method'},405);
    if(!sameOriginWrite()||req.headers['x-sigren-action']!=='onboarding')return json(res,{error:'forbidden'},403);
    const parsed=await readJsonBody(req,2000);
    if(parsed.error)return json(res,{error:'invalid'},parsed.error);
    const outcome=await action(parsed.body);
    if(!outcome.ok)return json(res,{ok:false,error:outcome.error},explainedStatus(outcome.status||502));
    return json(res,{ok:true,state:await onboarding.state()});
  }

  return async function handleOnboarding(request){
    if(!request.pathname.startsWith('/api/onboarding'))return false;
    try{
      return await answer(request);
    }catch{
      return json(request.res,{error:'failed'},500);
    }
  };
}
