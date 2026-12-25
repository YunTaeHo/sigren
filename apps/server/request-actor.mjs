import {timingSafeEqual} from 'node:crypto';
import {evaluateAccess} from './sigren-access.mjs';
import {OWNER_ID} from './owner-identity.mjs';

const owner=Object.freeze({id:OWNER_ID,role:'owner'});
const guest=Object.freeze({id:null,role:'guest'});
const agent=Object.freeze({id:'agent',role:'agent'});
export function localAgent(mode,h,token){
 if(mode!=='local'||h.origin!==undefined||typeof token!=='string'||!token||
    typeof h['x-sigren-agent-token']!=='string')return null;
 const actual=Buffer.from(h['x-sigren-agent-token']);
 const expected=Buffer.from(token);
 return actual.length===expected.length&&timingSafeEqual(actual,expected)?agent:null;
}

export function authenticateRequest(req,settings,token){
 const access=evaluateAccess(req,settings);
 const deny=()=>({access:{ok:false,status:403,reason:'unverified'},actor:guest});
 if(!access.ok)return {access,actor:guest};
 if(access.mode!=='local'||!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket?.remoteAddress))return deny();
 const h=req.headers;
 if('x-sigren-agent-token' in h){
  const actor=localAgent(access.mode,h,token);
  return actor?{access,actor}:deny();
 }
 return {access,actor:owner};
}
