import {select,positions,advanceQueue,limits,human} from './send-priority.mjs';
import {documentKind,awaitingLate} from './delivery-document.mjs';
import {readFile,writeFile,rename} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {originOf,deliveryInfo} from './talk-source.mjs';
import {canonicalAskKey} from '../../shared/protocol/msg-v1.js';

const DONE=new Set(['saved','queued','accepted']);
const FINAL_FAIL=new Set(['invalid','rejected','self']);
export const MAX_TRIES=4;
const LOOKUP_WINDOW=15*60000;
const BACKOFF=[60000,300000,900000];

const once=m=>/^(phone|route)-/.test(m.dedupKey||'');
// 직접 고른 전달(지금·대기)은 접수가 불확실하면 다시 부르지 않고 받는 쪽 기록만 확인한다.
const trackArrival=m=>!!m.mode||!once(m);
const UNSURE=new Set(['unconfirmed','error']);
const CHECK_MS=2*60000,CANCEL_MS=86400000;

export function createOutbox({file,deliver,autoRetry=true,turnOf,needed=()=>true,ready=()=>true,mark=()=>null,arrived=()=>false,now=()=>Date.now(),onChange=()=>{},onFail=()=>{}}){
  let db=null;const busy=new Set(),fresh=new Map();
  const load=async()=>{if(db)return db;try{db=JSON.parse(await readFile(file,'utf8'));}catch{db={items:[]};}
    for(const m of db.items)if(m.state==='sending'){
      // 보내다 꺼졌으면 새로 보내지 않고 도착 기록만 확인한다.
      if(trackArrival(m)){m.state='checking';m.result='unconfirmed';m.checkUntil=now()+CHECK_MS;}
      else m.state='failed';
    }
    return db;};
  // 동시에 보내므로 저장은 한 줄로 세운다(임시 파일 충돌 방지)
  let saving=Promise.resolve();
  const save=()=>{saving=saving.catch(()=>{}).then(async()=>{const t=file+'.tmp';await writeFile(t,JSON.stringify(db),{mode:0o600});await rename(t,file);});return saving;};
  const trim=()=>{
    const cut=now()-14*86400000;
    const keep=db.items.filter(m=>m.state==='waiting'||m.state==='sending'||m.state==='checking'||m.state==='failed'||
      (m.state==='cancelled'&&m.reqIds&&m.doneAt>now()-CANCEL_MS));
    const done=db.items.filter(m=>m.state==='sent'&&m.at>cut);
    // 업무가 몰려도 직접 대화의 전달 근거까지 지우지 않는다. 기존 14일 만료 유지.
    const human=done.filter(m=>originOf(m)==='human').slice(-300);
    const other=done.filter(m=>originOf(m)!=='human').slice(-300);
    db.items=[...keep,...human,...other].sort((a,b)=>a.at-b.at);
  };
  const waitingHuman=id=>db.items.find(m=>m.id===id&&m.state==='waiting'&&originOf(m)==='human');
  const landed=m=>{try{return m.since!=null&&arrived(m)===true;}catch{return false;}};
  const confirmed=m=>{m.state='sent';m.result='saved';m.doneAt=now();delete m.checkUntil;};
  async function checkUnsure(){
    for(const m of db.items){
      if(m.state!=='checking'&&!awaitingLate(m,now()))continue;
      if(landed(m))confirmed(m);
      else if(m.state==='checking'&&now()>=m.checkUntil){m.state='failed';m.doneAt=now();try{onFail(m);}catch{}}
      else continue;
      await save();onChange(m);
    }
  }
  const box={
    load,
    list(key){return (db?.items||[]).filter(m=>!key||m.key===key);},
    view(watches=[]){ // 화면용: 세션마다 직접 보낸 말과 나머지를 따로 제한
      const byDelivery=new Map(watches.filter(w=>w.kind==='ask').map(w=>[w.outboxId,w]));
      const places=positions(db?.items||[],now());
      const out={};for(const m of db?.items||[]){if(m.state==='cancelled')continue;(out[m.key]||=[]).push({...deliveryInfo(m,byDelivery.get(m.id)),...places.get(m.id),id:m.id,text:m.documentKind&&m.source==='work'?'내부 전달':m.label||m.text,preset:m.preset||null,at:m.at,state:m.state,mode:m.mode||null,result:m.result||null,doneAt:m.doneAt||null});}
      for(const k of Object.keys(out)){
        let direct=0,other=0;
        out[k]=out[k].reverse()
          .filter(m=>m.source==='human'?['waiting','sending','checking'].includes(m.state)||++direct<=20:++other<=20).reverse();
      }
      return out;
    },
    async add({key,text,preset,label,dedupKey,villager,mode,holdChoice,direct,turn,reqId}){
      await load();
      // 같은 요청의 재시도는 이미 보냈거나 취소했어도 새 건으로 만들지 않는다.
      const again=reqId&&db.items.find(x=>x.key===key&&x.reqIds?.includes(reqId));
      if(again){if(fresh.has(again))await fresh.get(again);return {...again,duplicate:true};}
      const source=originOf({villager,preset,label});
      const dk=dedupKey||canonicalAskKey(text);
      const dup=db.items.find(x=>{
        if(villager?.kind==='result'&&villager.watchId&&x.key===key&&x.watchId===villager.watchId)return true;
        if(dedupKey?.startsWith('route-')&&x.key===key&&x.dedupKey===dedupKey)return true;
        if(source==='human'&&x.state==='waiting'&&direct&&x.mode==='hold')return false;
        if(x.key!==key||(x.preset||null)!==(preset||null))return false;
        // 출처를 아는 직접 인용은 내부 전달의 재시도가 아니다. 구형 재시도는 원문 그대로 비교한다.
        if(source!=='unknown'&&originOf(x)!==source)return false;
        if(!dedupKey&&(source==='work'||originOf(x)==='work')&&x.text!==text)return false;
        return (x.dedupKey||canonicalAskKey(x.text))===dk&&(mode&&reqId?['waiting','sending','checking']:['waiting','sending','checking','sent']).includes(x.state)&&now()-x.at<30*60000;
      });
      // 최초 저장이 실패하면 동시에 들어온 같은 요청에도 실패를 돌려준다.
      if(dup&&fresh.has(dup))await fresh.get(dup);
      if(dup){
        if(reqId&&!dup.reqIds?.includes(reqId)){
          const before=dup.reqIds;
          dup.reqIds=[...(before||[]),reqId];
          const pending=save();
          fresh.set(dup,pending);
          try{
            await pending;
          }catch(error){
            dup.reqIds=dup.reqIds.filter(item=>item!==reqId);
            if(!dup.reqIds.length&&!before)delete dup.reqIds;
            throw error;
          }finally{
            if(fresh.get(dup)===pending)fresh.delete(dup);
          }
        }
        if(mode==='now'&&dup.state==='waiting')await box.sendNow(dup.id);
        return {...dup,duplicate:true};
      }
      const m={id:randomUUID(),key,text,source,documentKind:documentKind(source,villager),...(source==="work"&&villager?.ackOnly?{ackOnly:true}:{}),...(villager?.watchId?{watchId:villager.watchId}:{}),...(villager&&key.startsWith('villager:')?{villager}:{}),preset:preset||null,label:label||null,dedupKey:dk,at:now(),state:'waiting',tries:0,nextAt:0,...(reqId?{reqIds:[reqId]}:{}),...(mode?{mode}:{}),...(direct&&source==='human'?{direct:true,nowAt:now()}:{}),...(mode==='hold'?{turn:turn??null}:{})};
      if(mode==='hold'&&source==='human'&&!preset)m.holdChoice=holdChoice==='button'?'button':'unknown';
      db.items.push(m);trim();
      const pending=save();fresh.set(m,pending);
      try{await pending;}
      catch(e){db.items=db.items.filter(x=>x!==m);throw e;}
      finally{fresh.delete(m);}
      onChange();return m;
    },
    async tick(onlyKey){
      await load();await checkUnsure();
      const t=now(), queues=new Map();
      const checking=new Set(db.items.filter(m=>m.state==='checking').map(m=>m.key));
      let dirty=false;
      for(const m of db.items){
        if(m.state!=='waiting'||onlyKey&&onlyKey!==m.key||busy.has(m.key)||checking.has(m.key))continue;
        if(!fresh.has(m)&&!human(m)&&!needed(m)){
          m.state='cancelled';m.doneAt=t;m.result='obsolete';dirty=true;continue;
        }
        if(!queues.has(m.key))queues.set(m.key,[]);
        queues.get(m.key).push(m);
      }
      const picks=[];
      for(const [key,rows] of queues){
        let turn;
        try{turn=turnOf?.(key);}catch{turn={error:true};}
        for(const m of rows){
          if(turn?.error&&m.unknownAt==null){m.unknownAt=t;dirty=true;}
          if(!turn?.error&&m.unknownAt!=null){delete m.unknownAt;dirty=true;}
        }
        const candidates=rows.filter(m=>m.mode==='now'||(turn?.error?t-m.unknownAt>=limits.unknown:
          !turn?.running&&(turnOf||m.mode!=='hold'||ready(m))));
        const {batch,urgent,quotaUsed}=select(candidates,t,!!turn?.running,rows);
        if(!batch.length||batch.some(m=>fresh.has(m)||!urgent&&m.nextAt>t))continue;
        picks.push({key,batch,urgent,quotaUsed,rows});
      }
      if(dirty&&!picks.length){await save();onChange();}
      await Promise.all(picks.map(async ({key,batch,urgent,quotaUsed,rows})=>{
        busy.add(key);
        let saveFailed=false;
        try{
          for(const m of batch){
            m.state='sending';m.tries++;
            if(trackArrival(m)&&m.since==null)try{m.since=mark(m);}catch{m.since=null;}
          }
          try{await save();}
          catch(e){
            saveFailed=true;
            for(const m of batch){m.state='waiting';m.tries--;}
            throw e;
          }
          const obsolete=batch.filter(m=>!human(m)&&!needed(m));
          if(obsolete.length){
            for(const m of batch){m.state='waiting';m.tries--;}
            for(const m of obsolete){m.state='cancelled';m.doneAt=now();m.result='obsolete';}
            await save();onChange();return;
          }
          const lead=batch.at(-1);
          let r;
          const fallback=batch.every(m=>t-(m.unknownAt??m.senderUnknownAt??t)>=limits.unknown);
          for(const m of batch)m.dispatchAt=now();
          try{r=await deliver(urgent?{...lead,mode:'now'}:fallback?{...lead,fallback}:lead,batch);}
          catch(e){r={status:'error',detail:String(e?.message||e).slice(0,120)};}
          for(const m of batch){
            const st=r?.status||'error';
            if(st==='deferred'||st==='unknown_turn'){
              m.state='waiting';m.tries--;
              if(st==='unknown_turn')m.senderUnknownAt??=now();
              else delete m.senderUnknownAt;
              continue;
            }
            delete m.senderUnknownAt;
            // 전송 전 목록 조회 실패는 전송 횟수를 소진하지 않는다.
            const lookup=st==='lookup_failed'&&!once(m)&&m.mode!=='now';
            if(lookup){
              m.tries--;
              m.lookupAt??=now();
              m.lookupFailures=(m.lookupFailures||0)+1;
            }else{
              delete m.lookupAt;delete m.lookupFailures;
            }
            if(DONE.has(st)){m.state='sent';m.result=st;m.doneAt=now();}
            else if(trackArrival(m)&&UNSURE.has(st)){m.state='checking';m.result='unconfirmed';m.checkUntil=now()+CHECK_MS;}
            else if(lookup&&now()-m.lookupAt<LOOKUP_WINDOW){
              m.state='waiting';m.result=st;
              m.nextAt=now()+(m.lookupFailures<=3?5000:30000);
            }
            else if(lookup||once(m)||m.mode==='now'||FINAL_FAIL.has(st)||m.tries>=MAX_TRIES){m.state='failed';m.result=st;m.doneAt=now();try{onFail(m);}catch{}}
            else{
              m.state='waiting';m.result=st;
              m.nextAt=now()+BACKOFF[Math.min(m.tries-1,BACKOFF.length-1)];
            }
          }
          if(DONE.has(r?.status)){
            advanceQueue(rows,batch,quotaUsed);
          }
          await save();for(const m of batch)onChange(m);
        }finally{
          busy.delete(key);
          const retry=batch.find(m=>m.state==='waiting'&&m.result==='lookup_failed');
          if(!saveFailed&&autoRetry&&retry){
            setTimeout(()=>{if(retry.state==='waiting')box.tick(key).catch(()=>{});},Math.max(0,retry.nextAt-now())).unref();
          }
          if(!saveFailed&&autoRetry&&!batch.some(m=>m.state==='waiting')&&db.items.some(x=>x.key===key&&x.mode==='now'&&x.state==='waiting'&&x.nextAt<=now()))setImmediate(()=>box.tick(key).catch(()=>{}));
        }
      }));
    },
    async retry(id){await load();const m=db.items.find(x=>x.id===id);if(!m||m.state!=='failed')return false;
      if(trackArrival(m)&&landed(m)){confirmed(m);await save();onChange();return true;}
      delete m.lookupAt;delete m.lookupFailures;
      m.state='waiting';m.tries=0;m.nextAt=0;await save();onChange();return true;},
    async sendNow(id){await load();const m=waitingHuman(id);if(!m)return false;m.mode='now';m.nowAt??=now();m.nextAt=0;await save();onChange();return true;},
    async cancel(id){await load();const m=waitingHuman(id);if(!m)return null;m.state='cancelled';m.doneAt=now();await save();onChange();return m;},
  };
  return box;
}
