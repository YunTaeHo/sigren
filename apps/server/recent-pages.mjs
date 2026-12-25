import {randomUUID} from 'node:crypto';
import {messagesFor,recentSelection,readWithin} from './session-recent.mjs';

// 원문을 쌓지 않는다. 사용자가 다시 조회할 때 같은 대화의 공개 기록만 다시 읽는다.
// 최근 목록은 종류별로 잘리므로 마지막 시각 대신 원본 순번과 이미 준 항목을 기억한다.
export function createRecentPages({orders,reports,readVillager,readJournal,readTerminal,timeoutMs,now=Date.now}){
  const cursors=new Map();
  const ttl=30*60_000;
  function remember(key,state){
    const token=randomUUID();
    cursors.set(token,{key,state,at:now()});
    if(cursors.size>512)cursors.delete(cursors.keys().next().value);
    return token;
  }
  function page(key,rows,state){
    const messages=messagesFor(key,rows,orders(key),reports(key),true);
    const remaining=state?.seen?messages.filter(m=>!state.seen.has(m.id)&&(!state.ids||state.ids.has(m.id))):messages;
    const shown=state?remaining.slice(-60):recentSelection(remaining);
    const {upper,older}=rows.window??{};
    let nextBefore=null;
    if(remaining.length>shown.length){
      const seen=new Set(state?.seen);
      for(const m of shown)seen.add(m.id);
      nextBefore=remember(key,{before:upper,seen,terminal:!rows.window&&key.startsWith('orca:'),
        // 순번이 없는 터미널 자료는 처음 본 범위 안에서만 이어 준다.
        ids:rows.window?null:state?.ids??new Set(messages.map(m=>m.id))});
    }else if(older)nextBefore=remember(key,{before:older});
    return {messages:shown,nextBefore};
  }
  const pending=new Map();
  let starts=[];
  async function previous(key,token){
    const entry=cursors.get(token);
    if(!entry||entry.key!==key||now()-entry.at>=ttl)return null;
    if(pending.has(token))return pending.get(token);
    starts=starts.filter(t=>now()-t<1000);
    if(pending.size>=4||starts.length>=12)return {messages:[],error:'busy',nextBefore:null};
    starts.push(now());
    const request=readWithin(signal=>{
      const {state}=entry;
      const [provider,id]=key.split(':');
      const read=provider==='villager'?readVillager:readJournal;
      return state.terminal?readTerminal(id,signal):read(id,orders(key),{before:state.before,history:true});
    },timeoutMs).then(rows=>page(key,rows,entry.state)).catch(()=>({messages:[],error:'unavailable',nextBefore:null})).finally(()=>pending.delete(token));
    pending.set(token,request);
    return request;
  }
  return {first:(key,rows)=>page(key,rows),previous};
}
