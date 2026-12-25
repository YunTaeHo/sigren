import {readFile,writeFile,rename,mkdir} from 'node:fs/promises';
import {dirname} from 'node:path';
export const REPORT_ID=/^(villager|orca):[A-Za-z0-9_-]{1,100}@\d{10,14}$/;
const invalid={error:'invalid'};
const record=v=>v&&typeof v==='object'&&!Array.isArray(v);
const valid=(re,k)=>typeof k==='string'&&re.test(k)&&!Object.hasOwn(Object.prototype,k);
const fields=['marks','cleared','legacy','confirmed','requests'];

export function createReportMarks(file,{now=Date.now,reports=()=>({})}={}){
  let db,tail=Promise.resolve();
  // 첫 읽기부터 파일 교체까지 한 줄로 처리. 저장 실패 시 미확정 값을 노출하지 않는다.
  function serial(fn){
    const job=tail.then(async()=>{
      if(!db){
        let data;
        try{data=JSON.parse(await readFile(file,'utf8'));}
        catch(e){if(e.code!=='ENOENT')throw e;data={marks:{}};}
        if(!record(data?.marks))throw Error('invalid report marks');
        for(const key of fields){
          if(data[key]===undefined)data[key]={};
          if(!record(data[key]))throw Error('invalid mark field');
        }
        db=data;
      }
      return fn(db);
    });
    tail=job.catch(()=>{});
    return job;
  }
  const snapshot=data=>({marks:data.marks,legacy:data.legacy,confirmed:data.confirmed,serverAt:now()});
  function migrate(d,rows,t){
    if(!Array.isArray(rows)||rows.length>50)return invalid;
    const history=reports();
    for(const row of rows){
      if(!record(row))return invalid;
      const {kind,key,at}=row;
      if(!Number.isSafeInteger(at)||at<=0||at>t)continue;
      if(kind==='seen'&&valid(/^(villager|orca):[A-Za-z0-9_-]{1,100}$/,key)){
        // 옛 서버는 마지막 표시 해제 시 행을 삭제했다. 미등록과 구별할 수 없어 후보로만 저장.
        const rep=history[key];
        for(const r of [rep,...(rep?.hist||[])]){
          if(!r?.at||!(r.at===at||(r.at<1797760619796&&r.at<=at)))continue;
          const id=key+'@'+Math.round(r.at);
          if(REPORT_ID.test(id)&&!d.marks[id]&&!d.cleared[id])d.legacy[id]=true;
        }
      }
    }
    return {ok:true};
  }
  function apply(d,b,t){
    if(b.migrate!==undefined)return migrate(d,b.migrate,t);
    const ids=b.ids??[b.id];
    if(!Array.isArray(ids)||!ids.length||ids.length>50)return invalid;
    if(b.kind==='confirm'){
      if(ids.some(id=>typeof id!=='string'))return invalid;
      for(const id of ids)if(id.startsWith('ask:')&&REPORT_ID.test(id.slice(4)))d.confirmed[id]??=t;
      return {ok:true};
    }
    const keys=['read','later'].filter(k=>Object.hasOwn(b,k));
    const resolve=b.kind==='resolveLegacy';
    if(resolve&&(keys.length!==1||keys[0]!=='read'))return invalid;
    if((!resolve&&b.kind!==undefined)||!keys.length||keys.some(k=>typeof b[k]!=='boolean')||ids.some(id=>!valid(REPORT_ID,id)))return invalid;
    const marks={};
    for(const id of ids){
      // 다른 기기가 먼저 처리한 복구 후보는 다시 열지 않는다. 일반 읽음 변경에는 적용하지 않는다.
      if(resolve&&(!d.legacy[id]||d.marks[id]||d.cleared[id]))continue;
      const m=d.marks[id]??{};
      for(const k of keys){
        if(b[k])m[k]||=t;
        else{delete m[k];d.cleared[id]=true;}
      }
      delete d.legacy[id];
      if(m.read||m.later)d.marks[id]=m;else delete d.marks[id];
      marks[id]=m;
    }
    return {ok:true,marks};
  }
  function update(body,reqId){
    return serial(async current=>{
      if(!record(body))return invalid;
      const t=now(),d=structuredClone(current);
      const retry=valid(/^[a-zA-Z0-9_-]{6,100}$/,reqId)&&!body.migrate;
      if(retry&&d.requests[reqId]>t-120000)return {ok:true,duplicate:true};
      const result=apply(d,body,t);
      if(result.error)return result;
      for(const [id,at] of Object.entries(d.requests))if(at<=t-120000)delete d.requests[id];
      if(retry)d.requests[reqId]=t;
      const json=JSON.stringify(d);
      if(json!==JSON.stringify(current)){
        await mkdir(dirname(file),{recursive:true});
        await writeFile(file+'.tmp',json,{mode:0o600});
        await rename(file+'.tmp',file);
        db=d;
      }
      return result;
    });
  }
  return {
    update,snapshot:()=>serial(snapshot),all:()=>serial(d=>({...d.marks})),
    async set(id,patch={}){const r=await update({...patch,id});return r.error?r:{ok:true,id,mark:r.marks[id]};},
  };
}
