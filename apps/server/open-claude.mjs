import {realpathSync} from 'node:fs';
import {homedir} from 'node:os';
import {basename,sep} from 'node:path';
import {claudeEnvironment} from './claude-command.mjs';

const READ_LIMIT=5000;
const KEEP_FOR=4000;
const OUTPUT_LIMIT=2*1024*1024;
const WANTS={'permission prompt':'permission','input needed':'question'};
const STATUSES=new Set(['busy','waiting','idle']);

const textOf=value=>typeof value==='string'?value.trim():'';

function statusOf(row){
  if(row.state==='blocked')return 'waiting';
  if(STATUSES.has(row.status))return row.status;
  if(row.state==='working')return 'busy';
  if(row.state==='done'||row.state==='stopped')return 'idle';
  return 'unknown';
}

function shortFolder(cwd,home){
  return cwd===home||cwd.startsWith(home+sep)?'~'+cwd.slice(home.length):cwd;
}

export function readAgentRows(stdout,{isOwn=()=>false,home=homedir()}={}){
  const rows=JSON.parse(String(stdout||''));
  if(!Array.isArray(rows)||rows.some(row=>!row||typeof row!=='object'||!textOf(row.cwd)))throw new Error('unexpected_output');
  return rows.filter(row=>!isOwn({sessionId:textOf(row.sessionId),cwd:row.cwd})).map((row,index)=>{
    const status=statusOf(row);
    return {
      id:textOf(row.sessionId)||textOf(row.id)||`row-${index}`,
      name:textOf(row.name),folder:basename(row.cwd)||row.cwd,path:shortFolder(row.cwd,home),status,
      ...(status==='waiting'?{wants:WANTS[textOf(row.waitingFor)]||'answer'}:{}),
    };
  });
}

function realPath(path){
  try{return realpathSync(path);}catch{return path;}
}

export function createOpenClaude({run,resolveClaude,env=process.env,ownSessionIds=()=>[],ownFolder='',home=homedir(),now=Date.now}){
  let kept=null;
  let reading=null;

  function isOwn({sessionId,cwd}){
    if(sessionId&&new Set(ownSessionIds()).has(sessionId))return true;
    const own=realPath(ownFolder);
    const folder=realPath(cwd);
    return Boolean(ownFolder)&&(folder===own||folder.startsWith(own+sep));
  }

  async function readNow(){
    const cli=resolveClaude();
    if(!cli?.exists)return {state:'unknown',why:'claude_not_installed',rows:[]};
    try{
      const {stdout}=await run(cli.path,['agents','--json'],{
        cwd:home,timeout:READ_LIMIT,maxBuffer:OUTPUT_LIMIT,env:claudeEnvironment(cli.path,env),
      });
      return {state:'ok',rows:readAgentRows(stdout,{isOwn,home})};
    }catch{
      return {state:'unknown',why:'unreadable',rows:[]};
    }
  }

  return function read(){
    if(kept&&now()-kept.at<KEEP_FOR)return Promise.resolve(kept.value);
    reading??=readNow().then(value=>{kept={at:now(),value};return value;}).finally(()=>{reading=null;});
    return reading;
  };
}
