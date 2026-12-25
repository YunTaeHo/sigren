// 시그렌 실행 상태·재시작 이력·최근 오류 3줄 관리(/api/health).
import {readFile,writeFile,mkdir,rename} from 'node:fs/promises';
import {dirname,join} from 'node:path';

const DAY_MS=24*60*60*1000;
const SECRET_PATTERN=/(?:xox[bp]-|gh[pousr]_|github_pat_|sk-|eyJ)[\w.-]{8,}|(?:postgres(?:ql)?:\/\/\S+)|(?:bearer\s+\S+)|(?:password|token|secret|api[_-]?key)\s*[:=]\s*\S+/gi;

export function sanitizeMessage(msg){
 return String(msg||'').replace(SECRET_PATTERN,'[redacted]').replace(/\s+/g,' ').trim().slice(0,200);
}

export function createRuntimeTracker({directory,startSource='manual',now=()=>Date.now()}={}){
 const stateFile=directory?join(directory,'runtime.json'):null;
 const startedAt=now();
 const errors=[];
 let starts=[];
 let saving=Promise.resolve();

 async function save(){
  if(!stateFile)return;
  const payload={starts,lastStartedAt:startedAt,lastSource:startSource,lastPid:process.pid};
  saving=saving.catch(()=>{}).then(async()=>{
   await mkdir(dirname(stateFile),{recursive:true});
   const tmp=`${stateFile}.${process.pid}.${Date.now()}.tmp`;
   await writeFile(tmp,JSON.stringify(payload,null,1),{mode:0o600});
   await rename(tmp,stateFile);
  });
  return saving;
 }

 async function init(){
  const t=now();
  if(stateFile){
   try{
    const prev=JSON.parse(await readFile(stateFile,'utf8'));
    if(Array.isArray(prev?.starts))starts=prev.starts.filter(x=>Number.isFinite(x)&&t-x<=DAY_MS);
   }catch{}
  }
  starts.push(startedAt);
  // 24시간 이전 기록 정리
  starts=starts.filter(x=>t-x<=DAY_MS);
  await save();
 }

 function recordError(source,message){
  const clean=sanitizeMessage(message);
  if(!clean)return;
  errors.unshift({at:now(),source:String(source||'sigren'),message:clean});
  if(errors.length>3)errors.length=3;
 }

 function summary(){
  const t=now();
  const recentStarts=starts.filter(x=>t-x<=DAY_MS);
  return {
   pid:process.pid,
   startedAt,
   uptimeMs:Math.max(0,t-startedAt),
   startSource,
   restarts24h:Math.max(0,recentStarts.length-1),
   recentErrors:errors.slice(0,3),
  };
 }

 return {init,recordError,summary};
}
