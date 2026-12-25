import {PRESETS} from './team-context.mjs';

const KEY=/^(villager|orca):(.+)$/;

export function createSessionReadRoutes({json,validId,sessionWork,pages,liveRecent,isAllowedVillager=null}){
  const canRead=(req,office,name)=>office&&req.headers['x-sigren-read']===name&&req.headers['sec-fetch-site']==='same-origin';

  function refusal(key){
    const found=KEY.exec(key);
    if(!found||!validId(found[2]))return [{error:'invalid'},400];
    if(isAllowedVillager&&(found[1]!=='villager'||!isAllowedVillager(found[2])))return [{error:'forbidden'},403];
    return null;
  }

  return async function handleSessionRead({req,res,pathname,parsedUrl,office}){
    if(pathname==='/api/presets'&&req.method==='GET'){
      if(!office||req.headers['x-sigren-read']!=='presets')return json(res,{error:'forbidden'},403);
      return json(res,{presets:PRESETS});
    }
    const name={'/api/session/work':'session-work','/api/session/recent':'session-recent'}[pathname];
    if(!name||req.method!=='GET')return false;
    if(!canRead(req,office,name))return json(res,{error:'forbidden'},403);
    const key=String(parsedUrl.searchParams.get('key')||'');
    const refused=refusal(key);
    if(refused)return json(res,...refused);
    res.setHeader('Cache-Control','private, no-store');
    if(name==='session-work')return json(res,sessionWork(key));
    if(parsedUrl.searchParams.has('before')){
      const prior=await pages.previous(key,parsedUrl.searchParams.get('before'));
      return prior?json(res,prior):json(res,{error:'invalid_before'},400);
    }
    return json(res,await liveRecent(key,parsedUrl.searchParams.get('live')==='1'));
  };
}
