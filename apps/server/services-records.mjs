import {join,dirname} from 'node:path';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {existsSync,readFileSync} from 'node:fs';
import {execFile} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {createWorkReader} from './session-work.mjs';
import {createReports} from './team-context.mjs';

const ENDED=['done','completed','idle','stopped','cancelled','canceled','failed','error','interrupted'];
const claim=(why,mismatch=false)=>({verified:false,mismatch,why});

async function loadAgentToken(file){
  try{
    return (await readFile(file,'utf8')).trim();
  }catch{
    const token=randomBytes(24).toString('base64url');
    await mkdir(dirname(file),{recursive:true});
    await writeFile(file,token,{mode:0o600});
    return token;
  }
}

export function createFileEvidence(roots){
  return evidence=>{
    if(evidence?.t!=='file'||typeof evidence.at!=='string')return claim('claim_only');
    const place=/^([^:\s][^:]*?)(?::(\d+))?(?:-\d+)?$/.exec(evidence.at.trim());
    if(!place||!roots.length)return claim('claim_only');
    const line=Number(place[2]||0);
    const relative=!place[1].startsWith('/');
    const candidates=roots.map(root=>join(root,place[1]));
    const path=relative?candidates.find(item=>existsSync(item))||candidates[0]:place[1];
    if(!roots.some(root=>path===root||path.startsWith(root+'/')))return claim('out_of_scope');
    if(!existsSync(path))return claim('file_missing',true);
    const probe=String(evidence.out||'').replace(/\s+/g,' ').trim();
    if(!line||!probe)return claim('line_required');
    if(probe.length<3)return claim('probe_too_short');
    try{
      const lines=readFileSync(path,'utf8').split('\n');
      const nearby=lines.slice(Math.max(0,line-4),line+3).join(' ').replace(/\s+/g,' ');
      return nearby.includes(probe)?{verified:true,why:'file_checked'}:claim('line_mismatch',true);
    }catch{
      return claim('read_failed');
    }
  };
}

function createMacNotice(env){
  const clean=text=>String(text).replace(/["\\]/g,'').slice(0,180);
  return (title,body)=>{
    if(env.SIGREN_NOTIFY==='0')return;
    execFile('osascript',['-e',`display notification "${clean(body)}" with title "${clean(title)}"`],()=>{});
  };
}

export async function createRecordsServices({runtimeDir,env,opts,getResult,later,emptySessions=false}){
  const agentToken=await loadAgentToken(join(runtimeDir,'agent-token'));
  const reports=createReports({
    file:join(runtimeDir,'agent-reports.json'),
    verifyEv:createFileEvidence(env.SIGREN_WORK_DIR?[env.SIGREN_WORK_DIR]:[]),
    onSaved:(key,report)=>later.watches.reportSaved?.(key,report),
  });
  await reports.load();
  const sessionWork=opts.sessionWork??createWorkReader({
    ...(emptySessions?{read:()=>({turn:null,steps:new Map(),plan:[],seen:0})}:{}),
    ended:key=>{
      const [provider,id]=key.split(':');
      const list=getResult()?.[provider];
      return ENDED.includes(list?.listed?.get(id)?.status)?list.checkedAt:null;
    },
  });
  return {agentToken,reports,pingMac:createMacNotice(env),sessionWork};
}
