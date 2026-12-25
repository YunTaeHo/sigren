import test from 'node:test';
import assert from 'node:assert/strict';
import {createLiveRecent,orcaRow,villagerRow} from './session-recent.mjs';
import {createRecentPages} from './recent-pages.mjs';
import {talkChannels} from '../office/src/talk-channels.js';

const key='orca:sample01';
const answer=(text,partial=false)=>({id:'a',role:'assistant',at:200,text,partial});
const guard=p=>Promise.race([p,new Promise(resolve=>setTimeout(()=>resolve({error:'stuck'}),150))]);

test('종료되지 않은 조회를 합쳐도 제한 시간 뒤 자리가 풀리고 늦은 답은 무시한다',async()=>{
 const gate=Promise.withResolvers();let calls=0;
 const read=createLiveRecent({timeoutMs:15,readJournal:()=>++calls===1?gate.promise:[answer('최신')]});
 const first=read(key);
 assert.equal(read(key),first);
 assert.equal((await guard(first)).error,'unavailable');
 const next=await read(key);
 assert.equal(next.messages[0].text,'최신');
 gate.resolve([answer('오래된 답')]);await new Promise(r=>setImmediate(r));
 assert.deepEqual(await read(key),next);
 assert.equal(calls,2);
});

test('일반 조회가 늦게 끝나도 실시간으로 받은 완료 답이 뒤집히지 않는다',async()=>{
 const gate=Promise.withResolvers();let calls=0;
 const read=createLiveRecent({readJournal:()=>++calls===1?gate.promise:[answer('완료')]});
 const old=read(key,false);
 await new Promise(r=>setImmediate(r));
 const fresh=await read(key);
 assert.equal(fresh.messages[0].text,'완료');
 assert.equal((await guard(read(key,false))).messages?.[0]?.text,'완료');
 gate.resolve([answer('이전',true)]);
 assert.equal((await old).messages[0].text,'완료');
 assert.equal((await read(key,false)).messages[0].text,'완료');
});

test('거부된 조회는 캐시하지 않고 같은 대화에서 바로 재시도한다',async()=>{
 let calls=0;
 const read=createLiveRecent({readVillager:async()=>{if(!calls++)throw Error('reject');return [answer('복구')];}});
 assert.equal((await read('villager:sample01')).error,'unavailable');
 assert.equal((await read('villager:sample01')).messages[0]?.text,'복구');
});

for(const provider of ['villager','orca']){
 test(provider+' 4000자 뒤 두 번 갱신과 완료를 같은 공개 답으로 유지하고 뒷부분도 검사한다',async()=>{
  const session=provider+':sample01';
  const order={key:session,id:'m',source:'human',state:'sent',text:'질문',at:100};
  const user={id:'q',role:'user',text:order.text,at:100};
  let now=0,step=0;
  const prefix='가'.repeat(4100);
  const load=()=>{
   const text=prefix+['첫째','둘째','완료',' token=example','비공개'][step];
   const hidden=step===4,partial=step<2;
   const row=provider==='orca'?orcaRow({r:'assistant',p:JSON.stringify({messageId:'a',observedAt:200,hidden,partial,body:{blocks:[{type:'text',text}]}})}):
    villagerRow({kind:'message',seq:2,at:200,body:JSON.stringify({message:{id:'a',role:'assistant',content:text,hidden,partial,stopReason:partial?null:'stop'}})},()=>[]);
   return [user,row];
  };
  const sources={readVillager:load,readJournal:load,now:()=>now,orders:()=>[order],reports:()=>null};
  const read=createLiveRecent({...sources,pages:createRecentPages(sources)});
  let id;
  for(;step<5;step++,now+=1000){
   const {messages}=await read(session);
   const replies=talkChannels({messages,orders:[order]}).chat.filter(x=>x.h?.role==='assistant');
   if(step>=3){assert.equal(replies.length,0);continue;}
   assert.equal(replies.length,1);
   const h=replies[0].h;
   id??=h.id;assert.equal(h.id,id);assert.equal(h.lane,'direct');assert.equal(h.partial,step<2);
   assert.equal(h.text.slice(4100),['첫째','둘째','완료'][step]);
  }
 });
}

test('과거 조회가 끝나지 않아도 같은 위치로 재시도하고 기록이 섞이지 않는다',async()=>{
 let calls=0;
 const rows=Array.from({length:16},(_,i)=>({role:'user',text:'질문'+i,id:i,at:100+i}));
 const pages=createRecentPages({timeoutMs:15,orders:()=>[],reports:()=>null,readVillager:()=>++calls===1?new Promise(()=>{}):rows});
 const session='villager:sample01',cursor=pages.first(session,rows).nextBefore;
 assert.equal((await guard(pages.previous(session,cursor))).error,'unavailable');
 assert.equal((await pages.previous(session,cursor)).messages.length,4);
});

test('남은 네 자리가 모두 멈춰도 원본 명령을 취소하고 새 공개 답을 받는다',async()=>{
 let blocked=true,aborts=0;
 const read=createLiveRecent({timeoutMs:15,readJournal:()=>[],readTerminal:(id,signal)=>{
  if(!blocked)return {orcaSessionId:id,entries:[{kind:'message',...answer('복구')}],state:'done'};
  return new Promise((_,reject)=>signal.addEventListener('abort',()=>{aborts++;reject(Error('aborted'));},{once:true}));
 }});
 const stuck=Array.from({length:4},(_,i)=>read(key+i));
 assert.equal((await read(key)).error,'busy');
 assert.ok((await Promise.all(stuck)).every(r=>r.error==='unavailable'));
 assert.equal(aborts,4);
 blocked=false;
 const normal=await read(key,false);
 assert.equal(normal.state,'done');
 assert.equal(normal.messages[0].text,'복구');
});

test('일반 조회 캐시는 실시간 요청을 가로막지 않고 작성 중인 답을 20초간 고정하지 않는다',async()=>{
 let t=0,calls=0;
 const read=createLiveRecent({now:()=>t,readJournal:()=>[answer('답'+(++calls),calls===2)]});
 assert.equal((await read(key,false)).messages[0].text,'답1');
 assert.equal((await read(key,false)).messages[0].text,'답1');
 assert.equal((await read(key)).messages[0].text,'답2');
 t=1000;
 assert.equal((await read(key,false)).messages[0].text,'답3');
});

test('느린 원본 읽기가 만료된 뒤 끝나도 다른 경로로 재조회하지 않는다',async()=>{
 const gate=Promise.withResolvers();let terminalCalls=0;
 const read=createLiveRecent({timeoutMs:15,readJournal:()=>gate.promise,readTerminal:()=>{terminalCalls++;return {entries:[]};}});
 assert.equal((await read(key)).error,'unavailable');
 gate.resolve([]);
 await new Promise(r=>setImmediate(r));
 assert.equal(terminalCalls,0);
});
