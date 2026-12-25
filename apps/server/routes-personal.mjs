import {explainedStatus} from './routes-onboarding.mjs';
import {matchesStaffToken} from './staff-token.mjs';

export function createPersonalRoutes({json,readJsonBody,personalConnect,ownerStore,staffToken='',reports=null,live=null,livePush=null,onShutdown=null}){
  const isStaffTokenRequest=req=>matchesStaffToken(req.headers['x-sigren-staff-token'],staffToken);
  const canOwnerWrite=(req,office,sameOriginWrite)=>office&&sameOriginWrite()&&req.headers['x-sigren-action']==='personal';

  return async function handlePersonal({req,res,pathname,office,sameOriginWrite}){
    if(pathname==='/api/owner'){
      if(!office)return json(res,{error:'forbidden'},403);
      if(req.method==='GET'){
        const profile=ownerStore?await ownerStore.load():{configured:false,name:'주인',call:'대표님'};
        return json(res,{owner:profile,villagerAvailable:Boolean(personalConnect.activeCli?.())});
      }
      if(req.method==='POST'){
        if(!sameOriginWrite()||req.headers['x-sigren-action']!=='owner')return json(res,{error:'forbidden'},403);
        const parsed=await readJsonBody(req,2000);
        if(parsed.error)return json(res,{error:'invalid'},parsed.error);
        const saved=ownerStore?await ownerStore.save({...(parsed.body||{}),configured:true}):parsed.body||{};
        if(typeof globalThis!=='undefined')globalThis.__SIGREN_OWNER__=saved;
        return json(res,{ok:true,owner:saved});
      }
      return json(res,{error:'method'},405);
    }
    if(pathname==='/api/personal/roster'&&req.method==='GET'){
      if(!office&&!isStaffTokenRequest(req))return json(res,{error:'forbidden'},403);
      const members=await personalConnect.roster();
      return json(res,{members,villagerAvailable:Boolean(personalConnect.activeCli?.())});
    }
    if(pathname==='/api/personal/connect-head'&&req.method==='POST'){
      if(!canOwnerWrite(req,office,sameOriginWrite)){
        return json(res,{error:'forbidden'},403);
      }
      const parsed=await readJsonBody(req,2000);
      if(parsed.error)return json(res,{error:'invalid'},parsed.error);
      const outcome=await personalConnect.connectStaffHead({instruction:parsed.body?.instruction||''});
      return json(res,outcome,outcome.error?explainedStatus(outcome.status||500):200);
    }
    if(pathname==='/api/personal/connect-member'&&req.method==='POST'){
      if(!canOwnerWrite(req,office,sameOriginWrite)){
        return json(res,{error:'forbidden'},403);
      }
      const parsed=await readJsonBody(req,2000);
      if(parsed.error)return json(res,{error:'invalid'},parsed.error);
      const target=String(parsed.body?.seatId||'').trim();
      const teamId=String(parsed.body?.teamId||'').trim();
      const outcome=target
        ?await personalConnect.connectResident(target,{instruction:parsed.body?.instruction||''})
        :await personalConnect.ensureTeamHead(teamId,{instruction:parsed.body?.instruction||''});
      return json(res,outcome,outcome.error?outcome.status||500:200);
    }
    if(pathname==='/api/personal/delegate'&&req.method==='POST'){
      if(!canOwnerWrite(req,office,sameOriginWrite)&&!isStaffTokenRequest(req)){
        return json(res,{error:'forbidden'},403);
      }
      const parsed=await readJsonBody(req,4000);
      if(parsed.error)return json(res,{error:'invalid'},parsed.error);
      const outcome=await personalConnect.delegateToTeam({
        teamId:String(parsed.body?.teamId||'').trim(),
        instruction:parsed.body?.instruction||'',
      });
      return json(res,outcome,outcome.error?outcome.status||500:200);
    }
    if(pathname==='/api/personal/shutdown'&&req.method==='POST'){
      if(!canOwnerWrite(req,office,sameOriginWrite))return json(res,{error:'forbidden'},403);
      json(res,{ok:true,status:'stopping'});
      if(onShutdown)setTimeout(onShutdown,120).unref?.();
      return;
    }
    if(pathname==='/api/personal/delegations'&&req.method==='GET'){
      if(!office&&!isStaffTokenRequest(req))return json(res,{error:'forbidden'},403);
      const items=personalConnect.listDelegations?await personalConnect.listDelegations():[];
      return json(res,{items});
    }
    if(pathname==='/api/personal/report'&&req.method==='POST'){
      if(!isStaffTokenRequest(req)&&!canOwnerWrite(req,office,sameOriginWrite)){
        return json(res,{error:'forbidden'},403);
      }
      const parsed=await readJsonBody(req,4000);
      if(parsed.error)return json(res,{error:'invalid'},parsed.error);
      const owner=await ownerStore.load();
      const staffId=owner?.teamHeads?.staff||'';
      if(!staffId)return json(res,{error:'staff_not_connected'},409);
      if(!reports)return json(res,{error:'unavailable'},503);
      const outcome=await reports.set({
        key:`villager:${staffId}`,
        result:String(parsed.body?.result||'').trim(),
        why:String(parsed.body?.why||'').trim(),
        ask:String(parsed.body?.ask||'').trim(),
      });
      if(outcome?.ok&&live&&livePush){
        live.last='';
        setImmediate(()=>livePush().catch(()=>{}));
      }
      return json(res,outcome,outcome.error?outcome.status||400:200);
    }
    return false;
  };
}
