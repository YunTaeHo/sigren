import {createPersonalConnect} from './personal-connect.mjs';
import {loadOrCreateStaffToken} from './staff-token.mjs';
import {resolveClaudeCli} from './claude-cli-path.mjs';
import {createPersonalRoutes} from './routes-personal.mjs';
import {CLAUDE_COMMAND} from './conversation-run.mjs';
import {createConversationServices} from './services-conversation.mjs';
import {createMyTurn} from './my-turn.mjs';
import {createMyTurnRoutes} from './routes-my-turn.mjs';
import {createToolCheck} from './tool-check.mjs';
import {createOnboarding} from './onboarding.mjs';
import {createOnboardingRoutes} from './routes-onboarding.mjs';
import {readConversation,readSessionStatus,sessionExists,sendChecksFor,setAllowedSessionsResolver} from './villager-conversation.mjs';
import {setOwnSessionsForWork} from './session-work.mjs';
import {writeRuntimeBrief} from './runtime-brief.mjs';
import {createSystemRoutes} from './routes-system.mjs';
import {createSessionReadRoutes} from './routes-session-read.mjs';
import {createAgentRoutes} from './routes-agent.mjs';
import {createOrdersRoutes} from './routes-orders.mjs';
import {guardRequest} from './request-guard.mjs';
import {createStreamRoutes} from './routes-stream.mjs';
import {createOfficeRoutes} from './routes-office.mjs';
import {createOwnerStore} from './owner-profile.mjs';
import {createSessionsServices} from './services-sessions.mjs';
import {createRecordsServices} from './services-records.mjs';
import {createDeliveryServices} from './services-delivery.mjs';
import {createWatchServices} from './services-watch.mjs';
import {createLiveServices} from './services-live.mjs';
import {OFFICE_PORT} from './office-address.mjs';
import {cameraEvents} from './camera-events.mjs';
import {villagerHeading} from './villager-message.mjs';
import {createProtocolMetrics} from './protocol-metrics.mjs';
import {createReportMarks} from './report-marks.mjs';
import {join,resolve} from 'node:path';
import {authenticateRequest} from './request-actor.mjs';
import {officeAccess} from './sigren-access.mjs';
import {createRuntimeTracker} from './sigren-runtime.mjs';
import {createServer} from 'node:http';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {writeFile,unlink,mkdir,chmod} from 'node:fs/promises';
import {realpathSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const file=(s)=>fileURLToPath(new URL(s,import.meta.url));
export function villagerDoing(text){
 const title=villagerHeading(text);if(title)return title.slice(0,60);
 let s=String(text||'');
 const H='[대표 지시 · 시그렌 마을에서 직접]';
 if(s.includes(H)){const parts=s.split(H).map(x=>x.split(/\n\s*1\) 시작 전에 맥락을 읽으세요|\n\s*알아서 판단해 진행해 주세요/)[0].trim()).filter(Boolean);s=parts[parts.length-1]||'';}
 const watch=/^\[시그렌 지켜보기 결과\][^\[]*\[부탁 [0-9a-f]+\]\s*(.*)/s.exec(s);if(watch)s='부탁 결과 확인 · '+watch[1];
 const line=s.split('\n').map(x=>x.replace(/[*#>`_]/g,'').trim()).find(x=>x.length>1)||'';
 return line.replace(/\s+/g,' ').slice(0,60)||null;
}
const execRun=promisify(execFile);

async function readJsonBody(req,maxBytes){
 const chunks=[];let size=0;
 for await(const chunk of req){
  size+=chunk.length;
  if(size>maxBytes)return {error:413};
  chunks.push(chunk);
 }
 try{return {body:JSON.parse(Buffer.concat(chunks).toString('utf8'))};}
 catch{return {error:400};}
}

export async function createSigrenApp(opts={}){
 const env=opts.env??process.env;
 const port=opts.port??(env.SIGREN_PORT!==undefined?Number(env.SIGREN_PORT):OFFICE_PORT);
 const host=opts.host??'127.0.0.1';
 const runCommand=opts.run??execRun;

 const startSource=opts.startSource??'manual';

 const runtimeDir=opts.runtimeDir??(env.SIGREN_RUNTIME_DIR||file('./.sigren-runtime'));
 await mkdir(runtimeDir,{recursive:true,mode:0o700});
 await chmod(runtimeDir,0o700).catch(()=>{});
 const reportMarks=createReportMarks(join(runtimeDir,'report-marks.json'),{reports:()=>reports.view()});
 const runtime=createRuntimeTracker({directory:runtimeDir,startSource,now:opts.now});
 await runtime.init();
 const ownerStore=createOwnerStore(runtimeDir);
 const owner=await ownerStore.load();
 const staffAuth=loadOrCreateStaffToken(runtimeDir);

 const targets={villager:'',...opts.targets};
 if(owner?.teamHeads?.staff)targets.villager=owner.teamHeads.staff;
 const options={timeout:3500,maxBuffer:6*1024*1024,env:{...env,CI:'1',NO_UPDATE_NOTIFIER:'1'}};
 const conversationCommand=opts.villagerCli||(opts.run?'villager':CLAUDE_COMMAND);
 const tools=opts.tools??{
  villager:[conversationCommand,['session','list','--host','local','--json']],
 };
 const resolvedClaude=()=>resolveClaudeCli({explicit:opts.claudeCli||'',env});
 const conversations=await createConversationServices({
  runtimeDir,ownerStore,run:runCommand,env,resolveClaude:resolvedClaude,
  getPort:()=>servers.primary?.address()?.port??port,staffTokenFile:staffAuth.file,
  findDelivery:(key,id)=>outbox.list(key).find(message=>message.id===id),
 });
 const {run}=conversations;
 const readReplyAfter=(sessionId,afterSeq=0,{finalOnly=true}={})=>{
  if(!personalConnect.readOwnSessionIdsSync().has(sessionId))return null;
  const sessionStatus=readSessionStatus(sessionId);
  const conv=readConversation(sessionId,afterSeq>0?{after:afterSeq}:{});
  const candidates=(conv?.messages||[]).filter(item=>{
   if(item.role!=='assistant'||!String(item.text||'').trim())return false;
   if(finalOnly)return item.stopReason==='stop'||item.stopReason==='length';
   return true;
  });
  const last=candidates.at(-1);
  if(!last)return null;
  return {seq:last.seq,text:last.text,stopReason:last.stopReason||'',sessionStatus};
 };
 const readLastSeq=sessionId=>{
  if(!personalConnect.readOwnSessionIdsSync().has(sessionId))return 0;
  const conv=readConversation(sessionId,{});
  return conv?.messages?.at(-1)?.seq??0;
 };
 const personalConnect=createPersonalConnect({
  ownerStore,
  run,
  resolveCli:tools.villager[0]===CLAUDE_COMMAND?conversations.connection.resolve:()=>({path:tools.villager[0],exists:true}),
  options,
  readReplyAfter,
  readSessionStatus:sessionId=>personalConnect.readOwnSessionIdsSync().has(sessionId)?readSessionStatus(sessionId):'',
  readLastSeq,
  sessionExists:opts.sessionExists??(opts.run||opts.tools?null:sessionExists),
  onConnected:({resident,sessionId})=>{
   if(resident?.isStaffHead)targets.villager=sessionId;
   live.last='';
   setImmediate(()=>livePush().catch(()=>{}));
  },
  onDelegationForwarded:()=>{
   live.last='';
   setImmediate(()=>livePush().catch(()=>{}));
  },
 });
 await personalConnect.pruneMissingHeads().catch(()=>{});
 const delegationTimer=opts.autoStartTimers!==false
  ?setInterval(()=>personalConnect.pollPendingDelegations().catch(()=>{}),3000)
  :null;
 delegationTimer?.unref?.();
 const isAllowedVillager=sessionId=>{
  const clean=String(sessionId||'').trim();
  if(!clean)return false;
  return personalConnect.readOwnSessionIdsSync().has(clean);
 };
 setAllowedSessionsResolver(()=>personalConnect.readOwnSessionIdsSync());
 setOwnSessionsForWork(()=>personalConnect.readOwnSessionIdsSync());
 const emptySessions=opts.emptySessions??(env.SIGREN_EMPTY_SESSIONS==='1');
 const {getResult,villagerDoingCache,pages,liveRecent,validId,query,stage,read,villagerLocal}=createSessionsServices({
  run,options,opts:{...opts,emptySessions},tools,targets,runtime,getAllowedVillagerIds:()=>personalConnect.readOwnSessionIdsSync(),
  later:{get outbox(){return outbox;},get reports(){return reports;}},
 });
 const json=(res,data,code=200)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data));};
 const protocolMetric=createProtocolMetrics();
 const cameraLog=cameraEvents();
 const protocolJson=(res,route,request,data,status=200)=>{
  const body=JSON.stringify(data);
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});
  res.end(body);
  const metric=protocolMetric(route,request?.rv,request?.v,status,Buffer.byteLength(body));
  console.log('[protocol]',JSON.stringify(metric));
 };

 const {agentToken,reports,pingMac,sessionWork}=await createRecordsServices({runtimeDir,env,opts,getResult,emptySessions,
  later:{get watches(){return watches;}}});
 const {outbox}=await createDeliveryServices({opts,sessionWork,runtimeDir,targets,pingMac,run,tools,villagerLocal,query,
  later:{get watches(){return watches;},get live(){return live;},get livePush(){return livePush;}}});
 const {watches}=await createWatchServices({opts,runtimeDir,query,outbox,reports});
 const {live,contextSnapshot,sseWrite,livePush}=createLiveServices({
  read,villagerLocal,stage,watches,outbox,reports,villagerDoingCache,villagerDoing,targets,runtime,
 });

 async function healthPayload(accessMode){
  let villagerTool='unknown';
  try{
   const shouldProbe=opts.probeToolsInHealth??(opts.autoStartTimers!==false);
   const listed=getResult()||(shouldProbe?await read():null);
   if(!villagerLocal().reason)villagerTool='ok';
   else if(listed?.villager)villagerTool=listed.villager.reason?`error:${listed.villager.reason}`:'ok';
  }catch{}
  return {
   ok:true,
   ...runtime.summary(),
   accessMode,
   ports:{primary:servers.primary?.address()?.port??port},
   tools:{villager:villagerTool},
  };
 }

 const onShutdown=opts.onShutdown??(()=>{close().finally(()=>process.exit(0));});
 const toolCheck=opts.toolCheck??createToolCheck({
  run:runCommand,options,resolveClaude:resolvedClaude,selected:conversations.connection.selected,
 });
 const onboarding=await createOnboarding({
  runtimeDir,ownerStore,personalConnect,readReply:opts.readReply??readReplyAfter,
  sendChecks:opts.sendChecks??sendChecksFor,toolCheck,readStop:conversations.readStop,
 });
 const handleOnboarding=createOnboardingRoutes({json,readJsonBody,onboarding,toolCheck,
  chooseConnection:async engine=>{
   const outcome=await conversations.connection.choose(engine);
   if(!outcome.ok)return outcome;
   const saved=await ownerStore.load();
   globalThis.__SIGREN_OWNER__=saved;
   targets.villager=saved.teamHeads?.staff||'';
   live.last='';
   setImmediate(()=>livePush().catch(()=>{}));
   return outcome;
  }});
 const handlePersonal=createPersonalRoutes({json,readJsonBody,personalConnect,ownerStore,staffToken:staffAuth.token,reports,live,livePush,onShutdown});
 const handleMyTurn=createMyTurnRoutes({json,readMyTurn:createMyTurn({
  ledger:conversations.ledger,ownerStore,delegations:personalConnect.listDelegations,reports,reportMarks,outbox,
  readOpenClaude:conversations.readOpenClaude,
 })});
 const handleSystem=createSystemRoutes({json,cameraLog,readJsonBody,healthPayload});
 const handleSessionRead=createSessionReadRoutes({json,validId,sessionWork,pages,liveRecent,isAllowedVillager});
 const handleAgent=createAgentRoutes({json,outbox,watches,contextSnapshot,protocolJson,readJsonBody,reports,pingMac,live,livePush});
 const handleOrders=createOrdersRoutes({json,readJsonBody,reportMarks,sessionWork,outbox,isAllowedVillager});
 const handleStream=createStreamRoutes({json,targets,validId,watches,live,sseWrite,livePush,isAllowedVillager});
 const handleOffice=createOfficeRoutes({json,file,ownerStore});

 function createHandler(getBoundPort){
  return async(req,res)=>{
   const boundPort=getBoundPort();
   const {access,actor}=authenticateRequest(req,{boundPort,host},agentToken);
   if(actor.role==='guest'){
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    return json(res,{error:'forbidden',reason:access.reason},access.status||403);
   }
   const office=officeAccess(access)&&(actor.role==='owner'||req.method==='GET');
   const reqOrigin=access.expectedOrigin;
   const sameOriginWrite=()=>req.headers.origin===reqOrigin&&req.headers['sec-fetch-site']==='same-origin';

   res.setHeader('Cache-Control','no-store');
   res.setHeader('X-Content-Type-Options','nosniff');
   res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'self'; form-action 'none'");

   let parsedUrl;
   try{parsedUrl=new URL(req.url,reqOrigin);}catch{return json(res,{error:'invalid'},400);}
   const pathname=parsedUrl.pathname;
   // 주소가 맞지 않을 때만 false를 반환한다. 응답 본문이 없는 경우도 처리는 끝났다.
   const request={req,res,actor,pathname,parsedUrl,office,access,sameOriginWrite};
   if(await handlePersonal(request)!==false)return;
   if(await handleOnboarding(request)!==false)return;
   if(await handleMyTurn(request)!==false)return;
   if(await handleSystem(request)!==false)return;
   if(await handleSessionRead(request)!==false)return;
   if(await handleAgent(request)!==false)return;
   if(await handleOrders(request)!==false)return;
   if(req.method!=='GET'){res.writeHead(405).end();return;}

   if(await handleStream(request)!==false)return;
   if(await handleOffice(request)!==false)return;
   res.writeHead(404).end();
  };
 }

 const servers={primary:null};
 servers.primary=createServer(guardRequest(createHandler(()=>servers.primary?.address()?.port??port)));

 async function listen(){
  const bindPrimary=candidatePort=>new Promise((resolve,reject)=>{
   const onError=error=>{servers.primary.removeListener('listening',onListening);reject(error);};
   const onListening=()=>{servers.primary.removeListener('error',onError);resolve();};
   servers.primary.once('error',onError);
   servers.primary.once('listening',onListening);
   servers.primary.listen(candidatePort,host);
  });
  try{
   await bindPrimary(port);
  }catch(error){
   if(error?.code==='EADDRINUSE'&&port!==0){
    await bindPrimary(0);
   }else throw error;
  }
  const activePort=servers.primary.address().port;
  await writeFile(join(runtimeDir,'server.port'),String(activePort),{mode:0o600}).catch(()=>{});
  await writeRuntimeBrief(runtimeDir,activePort).catch(()=>{});
  return {port:activePort};
 }

 async function close(){
  for(const client of live.clients)client.end();
  live.clients.clear();
  if(live.timer){clearInterval(live.timer);live.timer=null;}
  clearInterval(delegationTimer);
  await unlink(join(runtimeDir,'server.port')).catch(()=>{});
  const stops=[];
  if(servers.primary?.listening)stops.push(new Promise(r=>{servers.primary.close(r);servers.primary.closeAllConnections?.();}));
  await Promise.all(stops);
  await conversations.close();
 }

 return {
  listen,
  close,
  runtime,
  servers,
 };
}

const isDirectEntry=()=>{
 if(!process.argv[1])return false;
 try{return realpathSync(fileURLToPath(import.meta.url)).normalize('NFC')===realpathSync(resolve(process.argv[1])).normalize('NFC');}
 catch{return false;}
};
if(isDirectEntry()){
 const app=await createSigrenApp();
 const bound=await app.listen();
 console.log(`시그렌: http://127.0.0.1:${bound.port}/`);
 const shutdown=()=>{app.close().finally(()=>process.exit(0));};
 process.on('SIGTERM',shutdown);
 process.on('SIGINT',shutdown);
}
