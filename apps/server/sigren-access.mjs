export const officeAccess=access=>access?.mode==='local';

const isForwarded=name=>name.startsWith('x-forwarded-')||name==='forwarded'||name.startsWith('tailscale-');

export function evaluateAccess(req,{boundPort,host='127.0.0.1'}={}){
 const reqHost=String(req.headers.host||'').trim().toLowerCase();
 const reqOrigin=req.headers.origin?String(req.headers.origin).trim():'';
 const deny=reason=>({ok:false,status:403,reason});
 try{new URL(req.url||'/','http://local');}catch{return {ok:false,status:400,reason:'bad_url'};}
 if(reqHost!==`${host}:${boundPort}`.toLowerCase())return deny('host_mismatch');
 if(Object.keys(req.headers).some(isForwarded))return deny('local_proxy_denied');
 const expectedOrigin=`http://${host}:${boundPort}`;
 if(reqOrigin&&reqOrigin!==expectedOrigin)return deny('local_origin_mismatch');
 if(String(req.headers['sec-fetch-site']||'')==='cross-site')return deny('cross_site');
 return {ok:true,mode:'local',expectedOrigin};
}
