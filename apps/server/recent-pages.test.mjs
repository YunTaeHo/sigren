import test from 'node:test';
import assert from 'node:assert/strict';
import {createRecentPages} from './recent-pages.mjs';
import {readWindow,createLiveRecent,orcaRow,villagerRow,messagesFor} from './session-recent.mjs';

function fixture(provider){
 const key=provider+':sample01',orders=[],raw=[];
 const add=(role,text,extra={})=>{
  const n=raw.length+1,at=10000+Math.floor(n/3);
  const message={id:'item'+n,role,content:text,stopReason:'stop',...extra};
  raw.push(provider==='orca'?{sequence:Math.floor(n/2),sequence_index:n%2,r:role,
   p:JSON.stringify({messageId:message.id,observedAt:at,body:{blocks:[{type:'text',text}],...extra}})}
   :{seq:n,at,kind:role==='user'?'input':'message',body:JSON.stringify({message})});
  return {id:message.id,at};
 };
 function input(text,source,meta={}){
  const r=add('user',text,meta);
  orders.push({key,source,state:'sent',text,id:'delivery'+raw.length,at:r.at});
  return r.id;
 }
 function read(_,history,window){
  return readWindow(key,history,c=>raw.filter(r=>!c||(provider==='orca'?
   r.sequence<c.sequence||r.sequence===c.sequence&&r.sequence_index<c.sequence_index:r.seq<c.seq)).slice(-60).reverse(),
   r=>provider==='orca'?orcaRow(r):villagerRow(r,()=>[]),window);
 }
 let now=0;
 let latest=null;
 const sources={readJournal:read,readVillager:read,orders:()=>orders,reports:()=>latest,now:()=>now};
 const pages=createRecentPages(sources);
 return {key,add,input,orders,setReports:v=>latest=v,read:()=>read(null,orders),pages,live:createLiveRecent({...sources,pages}),advance:t=>now+=t};
}
for(const provider of ['orca','villager']){
 test(provider+' 직접 질문 뒤 지켜보기 알림이 와도 원 질문에 연결된 공개 답만 대화에 유지',()=>{
  const f=fixture(provider);
  const notice='[시그렌 지켜보기 결과] 모의 확인';
  const original=f.input('질문','human',{turnId:'turn1'});
  f.add('assistant','점검 중',{channel:'commentary'});
  const watch=f.input(notice,'work',{turnId:'turn2'});
  f.add('assistant','내부 처리',{replyTo:watch,channel:'final'});
  f.add('assistant','중간 답',{turnId:'turn1',channel:'commentary'});
  f.add('assistant','직접 답',{replyToMessageId:original,channel:'final'});
  f.add('assistant','숨김',{hidden:true});
  f.add('assistant','password: test-value');
  f.add('assistant','별도 업무',{channel:'final'});
  f.input(notice,'human');
  const m=messagesFor(f.key,f.read(),f.orders);
  assert.deepEqual(m.filter(x=>x.lane==='direct').map(x=>x.text),['질문','점검 중','중간 답','직접 답',notice]);
  assert.deepEqual(m.filter(x=>x.lane==='work').map(x=>x.text),[notice,'내부 처리','별도 업무']);
  assert.ok(!JSON.stringify(m).includes('turn1'));
 });
 test(provider+' 동일 시각 포함 1200개 초과, 새 입력 도착·다른 대화·커서 만료',async()=>{
  const f=fixture(provider);
  for(let n=0;n<631;n++){
   f.add('user','질문'+n);
   f.add('assistant','답'+n);
  }
  let page=await f.live(f.key);
  assert.equal(page.messages.length,24);
  const token=page.nextBefore;
  assert.ok(token&&!token.includes(f.key));
  assert.equal(await f.pages.previous(provider+':other001',token),null);
  assert.equal(await f.pages.previous(f.key,token+'x'),null);
  f.add('user','이후 도착');
  const all=[];
  for(let i=0;page&&i<40;i++){
   assert.ok(!page.error);
   all.push(...page.messages);
   if(!page.nextBefore)break;
   f.advance(1000);
   page=await f.pages.previous(f.key,page.nextBefore);
  }
  assert.equal(page.nextBefore,null);
  assert.equal(new Set(all.map(m=>m.id)).size,1262);
  assert.equal(all.length,1262);
  assert.ok(!all.some(m=>m.text==='이후 도착'));
  f.advance(31*60000);
  assert.equal(await f.pages.previous(f.key,token),null);
 });
 test(provider+' 보고 20건과 지켜보기 13건을 분리해 장부와 본문이 일치한 시각만 연결',async()=>{
  const f=fixture(provider),reports=[];
  for(let i=0;i<20;i++){
   if(i<13)f.input('[시그렌 지켜보기 결과] 알림'+i,'work');
   const result='결과'+i;
   const {at}=f.add('assistant',result);
   reports.push({at,result});
   f.add('assistant','처리');
   f.add('assistant','추가 근거');
  }
  const latest={...reports.at(-1),hist:reports.slice(0,-1)};
  f.setReports(latest);
  const first=await f.live(f.key);
  const messages=[...first.messages];
  let cursor=first.nextBefore;
  while(cursor){
   const page=await f.pages.previous(f.key,cursor);
   messages.push(...page.messages);
   cursor=page.nextBefore;
  }
  assert.equal(messages.filter(m=>m.role==='user'&&m.lane==='work').length,13);
  assert.equal(messages.filter(m=>m.lane==='report').length,20);
  assert.ok(messages.every(m=>!m.reportAt||reports.some(r=>r.at===m.reportAt&&r.result===m.text)));
 });
}

test('지켜보기 입력은 대화로 올리지 않고 공개 최종 답에만 직접 요청 연결',()=>{
 const f=fixture('orca');
 const original=f.input('진행해 주세요','human');
 f.input('[시그렌 지켜보기 결과] 도착','work');
 f.add('assistant','처리 메모');
 const {at}=f.add('assistant','결과\n확인',{phase:'final_answer',replyTo:original});
 f.add('assistant','추가 처리',{phase:'final_answer'});
 const m=messagesFor(f.key,f.read(),f.orders,{at,result:'결과 확인'});
 assert.deepEqual(m.map(x=>x.lane),['direct','work','work','direct','work']);
 assert.equal(m[3].reportAt,at);
 assert.equal(m[3].deliveryId,m[0].deliveryId);
});

test('내부 요청·인증 정보·일치하지 않는 보고는 사람의 답이나 보고로 승격하지 않는다',()=>{
 const f=fixture('villager');
 f.input('진행해 주세요','human');
 f.input('내부 요청','work');
 f.add('assistant','업무 처리',{channel:'final'});
 f.add('assistant','token: mock-value');
 const {at}=f.add('assistant','내용 다름');
 const m=messagesFor(f.key,f.read(),f.orders,{at,result:'결과 확인'});
 assert.deepEqual(m.map(x=>x.lane),['direct','work','work','work']);
 assert.ok(!m.some(x=>x.reportAt));
});

test('지켜보기 뒤 사용자 수신자가 명시된 최종 답과 업무 처리만 한 답 구분',()=>{
 const f=fixture('villager');
 f.input('[시그렌 지켜보기 결과] 모의','work');
 f.add('assistant','단순 처리');
 f.add('assistant','사용자에게 공개',{recipient:'user'});
 const m=messagesFor(f.key,f.read(),f.orders);
 assert.deepEqual(m.map(x=>x.lane),['work','work','direct']);
});

test('이전 조회가 비공개 처리된 메시지를 되살리지 않고 실패 시 다른 기록으로 우회하지 않는다',async()=>{
 const key='orca:sample01';
 const rows=Array.from({length:20},(_,i)=>({id:i,role:'user',text:'질문'+i,at:i}));
 let count=0;
 const pages=createRecentPages({orders:()=>[],reports:()=>null,readTerminal:async()=>{count++;return []}});
 const first=pages.first(key,rows);
 const [a,b]=await Promise.all([pages.previous(key,first.nextBefore),pages.previous(key,first.nextBefore)]);
 assert.equal(count,1);
 assert.deepEqual(a,b);
 assert.deepEqual(a,{messages:[],nextBefore:null});
});

for(const provider of ['orca','villager']){
 test(provider+' 과거 조회에서 비공개·도구·숨긴 답과 내부 식별자를 응답에 포함하지 않는다',async()=>{
  const f=fixture(provider);
  f.add('assistant','공개 안내 villager:mockSession123456');
  f.add('assistant','비공개 내용',{visibility:'private'});
  f.add('assistant','도구 호출',{recipient:'tools'});
  f.add('assistant','비밀 내용',{channel:'analysis'});
  for(let i=0;i<90;i++)f.add('user','질문'+i);
  const all=[];
  let page=await f.live(f.key);
  while(page){
   all.push(...page.messages);
   if(!page.nextBefore)break;
   page=await f.pages.previous(f.key,page.nextBefore);
  }
  assert.equal(all.length,91);
  assert.deepEqual(all.filter(m=>m.role==='assistant').map(m=>m.text),['공개 안내 [담당자]']);
 });
}

test('오래된 보고는 보존된 장부만 대조하며 다른 답에 같은 보고 시각을 반복하지 않는다',()=>{
 const f=fixture('orca');
 const {at}=f.add('assistant','결과');
 f.add('assistant','결과');
 const items=messagesFor(f.key,f.read(),[],{at,result:'결과'});
 assert.equal(items.filter(x=>x.reportAt===at).length,1);
 const other={at:at+100,result:'다른 결과',hist:[{at,result:'결과'},...Array.from({length:19},(_,n)=>({at:at+n+1,result:'별개'}))]};
 assert.ok(!messagesFor(f.key,f.read(),[],other).some(x=>x.reportAt));
});

for(const provider of ['orca','villager']){
 test(provider+' 지켜보기 직후 대상 없는 최종 답은 업무에만 남기고 장부와 일치할 때만 보고로 연결',()=>{
  const f=fixture(provider);
  const original=f.input('직접 질문','human',{turnId:'question'});
  f.input('[시그렌 지켜보기 결과] 도착','work');
  const {at}=f.add('assistant','내부 처리 완료',{channel:'final'});
  f.add('assistant','연결된 답',{replyTo:original,channel:'final'});
  f.add('assistant','같은 차례의 답',{turnId:'question',channel:'final'});
  const rows=f.read();
  assert.equal(rows[2].final,true);
  const plain=messagesFor(f.key,rows,f.orders);
  assert.deepEqual(plain.map(m=>m.lane),['direct','work','work','direct','direct']);
  assert.equal(plain[2].deliveryId,plain[1].deliveryId);
  assert.equal(plain[2].reportAt,undefined);
  const linked=messagesFor(f.key,rows,f.orders,{at,result:'내부 처리 완료'});
  assert.equal(linked[2].lane,'report');
  assert.equal(linked[2].reportAt,at);
 });
}
