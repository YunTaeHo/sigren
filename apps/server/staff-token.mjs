import {randomBytes,timingSafeEqual} from 'node:crypto';
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';

export function loadOrCreateStaffToken(runtimeDir){
  const tokenFile=join(runtimeDir,'staff-token');
  mkdirSync(dirname(tokenFile),{recursive:true,mode:0o700});
  try{
    if(existsSync(tokenFile)){
      const existing=readFileSync(tokenFile,'utf8').trim();
      if(existing.length>=16)return {token:existing,file:tokenFile};
    }
  }catch{}
  const token=randomBytes(24).toString('base64url');
  writeFileSync(tokenFile,token,{mode:0o600});
  return {token,file:tokenFile};
}

export function matchesStaffToken(provided,expected){
  const a=Buffer.from(String(provided||''));
  const b=Buffer.from(String(expected||''));
  if(a.length===0||a.length!==b.length)return false;
  return timingSafeEqual(a,b);
}
