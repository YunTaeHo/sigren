import {accessSync,constants as fsConstants} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';

function isExecutable(filePath){
  if(!filePath)return false;
  try{
    accessSync(filePath,fsConstants.X_OK);
    return true;
  }catch{
    return false;
  }
}

export function resolveClaudeCli({explicit='',env=process.env,home=homedir()}={}){
  const explicitPath=String(explicit||'').trim();
  if(explicitPath)return {path:explicitPath,exists:isExecutable(explicitPath),source:'explicit'};
  const envPath=String(env.SIGREN_CLAUDE_CLI||'').trim();
  if(envPath)return {path:envPath,exists:isExecutable(envPath),source:'env'};
  const candidates=[
    {path:join(home,'.local/bin/claude'),source:'official-local-bin'},
    {path:'/opt/homebrew/bin/claude',source:'homebrew'},
    {path:'/usr/local/bin/claude',source:'usr-local'},
  ];
  for(const candidate of candidates){
    if(isExecutable(candidate.path))return {path:candidate.path,exists:true,source:candidate.source};
  }
  const pathDirs=String(env.PATH||'').split(':').filter(Boolean);
  for(const directory of pathDirs){
    const candidate=join(directory,'claude');
    if(isExecutable(candidate))return {path:candidate,exists:true,source:'path'};
  }
  return {path:'',exists:false,source:'missing'};
}
