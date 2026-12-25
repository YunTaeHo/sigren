export function createMyTurnRoutes({json,readMyTurn}){
  return async function handleMyTurn({req,res,pathname,office}){
    if(pathname!=='/api/my-turn')return false;
    if(!office||req.headers['x-sigren-read']!=='my-turn')return json(res,{error:'forbidden'},403);
    if(req.method!=='GET')return json(res,{error:'method'},405);
    return json(res,await readMyTurn());
  };
}
