import {deliveryDocument} from './delivery-document.mjs';
import {reportQuestion,buildTeamContext} from './team-context.mjs';
import {handoffView} from './watches.mjs';
import {RULES_VER,RULES_CORE,RULES_DIFF} from '../../shared/protocol/dict-v1.js';

const ROUTES={'/api/agent/context':'GET','/api/agent/report':'POST','/api/agent/watch':'POST'};

export function createAgentRoutes({json,outbox,watches,contextSnapshot,protocolJson,readJsonBody,reports,pingMac,live,livePush}){
  async function readContext(res,query){
    if(query.has('delivery')){
      const document=deliveryDocument(outbox,query.get('for'),query.get('delivery'));
      return document?json(res,document):json(res,{error:'not_found'},404);
    }
    const items=await watches.all().catch(()=>[]);
    const rv=query.get('rv');
    const context=buildTeamContext({...contextSnapshot(),handoffs:key=>handoffView(items,key)},{
      me:query.get('for')||null,rv,since:Number(query.get('since'))||0,includeRules:query.get('rules')==='1',
    });
    return protocolJson(res,'context',{rv},context);
  }

  async function saveReport(res,body){
    const outcome=await reports.set(body);
    if(!outcome.error){
      const title=String(body.result||body.goal||'').slice(0,90);
      pingMac('시그렌 · 새 보고',`${title}${reportQuestion(body.ask)?' · 대표님이 정할 것 있음':''}`);
      live.last='';
      setImmediate(()=>livePush());
    }
    return protocolJson(res,'report',body,outcome,outcome.error?outcome.status:200);
  }

  async function addWatch(res,body){
    const reply=(data,status)=>body.kind==='ask'?protocolJson(res,'ask',body,data,status):json(res,data,status);
    if(body.rv&&String(body.rv)!==RULES_VER){
      return reply({error:'stale_rules',currentRv:RULES_VER,rulesDiff:RULES_DIFF[RULES_VER]||null,rulesCore:RULES_CORE},426);
    }
    const outcome=await watches.add(body);
    const reminder=!body.rv&&!outcome.error?{currentRv:RULES_VER,rulesCore:RULES_CORE}:{};
    return reply({...outcome,...reminder},outcome.error?(outcome.status||400):200);
  }

  return async function handleAgent({req,res,actor,pathname,parsedUrl}){
    if(ROUTES[pathname]!==req.method)return false;
    if(actor.role!=='agent')return json(res,{error:'forbidden'},403);
    if(req.method==='GET')return readContext(res,parsedUrl.searchParams);
    const parsed=await readJsonBody(req,8000);
    if(parsed.error)return json(res,{error:'invalid'},parsed.error);
    return pathname==='/api/agent/report'?saveReport(res,parsed.body):addWatch(res,parsed.body||{});
  };
}
