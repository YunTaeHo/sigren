import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createOutbox} from './outbox.mjs';
import {readWindow,messagesFor,createLiveRecent,orcaRow,villagerRow,HISTORY_LIMIT} from './session-recent.mjs';
import {presetMessage} from './team-context.mjs';
import {formatVillager} from './villager-message.mjs';
import {talkItems} from '../office/src/talkItems.js';
import {summaryItems} from '../office/src/talk-view.js';

const base=1797816000000;
const quoted='[시그렌 지켜보기 결과] 직접 인용';
function order(key,i,source='work'){
 const at=base+i*1000;
 return {id:'m'+i,key,at,doneAt:at+1,text:i?'업무 '+i:quoted,source,state:'sent',result:'accepted'};
}
const wrap=m=>presetMessage(m.text,{key:m.key,slim:true});
const input=(m,text=wrap(m))=>({role:'user',id:m.id,text,at:m.at+2});
const answer=(m,text='공개 답')=>({role:'assistant',id:'a'+m.id,text,at:m.at+3});
function makeRaw(provider,row,seq){
 const {text,role,at,id}=row;
 if(provider==='orca')return {sequence:seq,sequence_index:0,r:role,p:JSON.stringify({
   messageId:id,observedAt:at,body:{blocks:[{type:'reasoning',text:'숨김'},{type:'text',text}]}})};
 return {seq,kind:role==='user'?'input':'message',at,body:JSON.stringify({message:{
   id,role,stopReason:'stop',content:[{type:'toolCall',text:'숨김'},{type:'text',text}]}})};
}
for(const provider of ['orca','villager']){
 test(provider+' 공개 기록 → 서버 → 화면에서 업무·보고 220건 뒤에도 직접 인용과 이전 답 보존',async()=>{
  const key=provider+':target01',orders=[],raw=[],reports=[];
  for(let i=0;i<=220;i++){
   const m=order(key,i,i?'work':'human');
   orders.push(m);
   const text=provider==='orca'?wrap(m):formatVillager(wrap(m),{kind:i?'notice':'instruction',body:m.text,from:i?'villager:worker01':'human'});
   const result=i?'보고 '+i:'이전 직접 답변';
   raw.push(makeRaw(provider,input(m,text),raw.length+1),makeRaw(provider,answer(m,result),raw.length+2));
   if(i)reports.push({result,at:m.at+4});
  }
  const latest={...reports.at(-1),hist:reports.slice(-20,-1)};
  let pages=0;
  const read=(_,history)=>readWindow(key,history,cursor=>{
   pages++;
   const end=cursor?raw.indexOf(cursor):raw.length;
   return raw.slice(Math.max(0,end-60),end).reverse();
  },x=>provider==='orca'?orcaRow(x):villagerRow(x,()=>[]));
  const rows=read(null,orders);
  assert.equal(pages,8);
  assert.equal(rows.slice(-60).filter(r=>r.text==='이전 직접 답변').length,0);
  const messages=messagesFor(key,rows,orders,latest);
  const live=createLiveRecent({readJournal:read,readVillager:read,orders:()=>orders,reports:()=>latest});
  assert.deepEqual((await live(key)).messages,messages);
  assert.deepEqual(messages.filter(m=>m.lane==='direct').map(m=>m.text),[quoted,'이전 직접 답변']);
  assert.equal(messages.filter(m=>m.lane==='work').length,12);
  assert.equal(messages.filter(m=>m.lane==='report'&&m.reportAt).length,12);
  assert.ok(messages.every(m=>!m.text.includes('숨김')));
  const {items,work}=talkItems({messages,orders:[orders[0],...orders.slice(-20)],reports:reports.slice(-20)});
  for(const list of [items,summaryItems(items,work)]){
   assert.equal(list.filter(x=>x.m?.text===quoted).length,1);
   assert.equal(list.filter(x=>x.h?.text==='이전 직접 답변').length,1);
  }
 });
}
test('우체통 보관과 화면 모두 업무 350건과 무관하게 직접 보낸 말을 보존',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'talk-retention-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const file=join(dir,'box.json'),key='villager:target01';
 const items=[order(key,-1300000,'human'),order(key,0,'human'),...Array.from({length:350},(_,i)=>order(key,i+1))];
 await writeFile(file,JSON.stringify({items}));
 const box=createOutbox({file,now:()=>base+400000});
 await box.add({key,text:'다음 업무',label:'업무'});
 const restored=createOutbox({file});
 await restored.load();
 assert.deepEqual(restored.list(key).filter(x=>x.source==='human').map(x=>x.id),['m0']);
 assert.equal(restored.view()[key].length,21);
 assert.equal(restored.view()[key][0].text,quoted);
});
test('늦게 접수된 여러 전달을 정확한 대상의 전체 봉투로만 분리하고 인용은 우선',()=>{
 const key='orca:target01',orders=[order(key,1),order(key,2)];
 const at=base+38*60000;
 const text=orders.map(wrap).join('\n\n');
 const batch={role:'user',id:'batch',text,at};
 const answer={role:'assistant',id:'reply',text:'처리',at:at+1};
 const messages=messagesFor(key,[batch,answer],orders);
 assert.deepEqual(messages.map(x=>x.lane),['work','work','work']);
 assert.equal(new Set(messages.map(x=>x.id)).size,3);
 assert.equal(messagesFor(key,[batch],orders.slice(1))[0].lane,'unknown');
 assert.equal(messagesFor(key,[{...batch,text:orders[0].text}],orders)[0].lane,'unknown');
 assert.equal(messagesFor(key,[{...batch,text:wrap(orders[0])}],orders)[0].lane,'work');
 const human={...order(key,3,'human'),at,doneAt:at,text};
 assert.equal(messagesFor(key,[batch],[...orders,human])[0].lane,'direct');
});
test('직접 답과 진행 중 답은 보고와 같아도 유지하고 다른 차례의 보고를 연결하지 않음',()=>{
 const key='orca:target01',m=order(key,0,'human'),r={result:'같음',at:base+5};
 const a=answer(m,'같음');
 assert.equal(messagesFor(key,[input(m),a],[m],r)[1].lane,'direct');
 assert.equal(messagesFor(key,[{...a,partial:true}],[],r)[0].lane,'unknown');
 assert.equal(messagesFor(key,[a,{...input(m),at:base+4}],[],r)[0].lane,'unknown');
 assert.equal(messagesFor(key,[a],[],r)[0].reportAt,r.at);
});
test('반복 조회 상한과 숨김 메시지, 등록되지 않은 대화도 업무 홍수와 별도로 유지',()=>{
 const key='orca:target01';
 let seen=0;
 readWindow(key,[],()=>Array(60).fill(null),()=>{seen++;return null;});
 assert.equal(seen,HISTORY_LIMIT);
 const messages=messagesFor(key,[{role:'user',id:0,at:base,text:'기존 입력'},
   {role:'assistant',id:1,at:base+1,text:'기존 답'},...Array.from({length:210},(_,i)=>order(key,i+2)).flatMap(m=>[input(m),answer(m)])],
   Array.from({length:210},(_,i)=>order(key,i+2)));
 assert.deepEqual(messages.filter(x=>x.lane==='unknown').map(x=>x.text),['기존 입력','기존 답']);
});
test('다음 질문 없이 보고가 이어져도 최초 답과 마지막 공개 답은 남긴다',()=>{
 const key='villager:target01',m=order(key,0,'human');
 const rows=[input(m),answer(m,'직접 답'),...Array.from({length:250},(_,i)=>answer(order(key,i+1),'후속 '+i))];
 const messages=messagesFor(key,rows,[m]);
 assert.equal(messages[0].text,quoted);
 assert.equal(messages[1].text,'직접 답');
 assert.equal(messages.at(-1).text,'후속 249');
 assert.equal(messages.length,13);
});
test('보고 시각이 질문보다 앞이거나 다른 차례인 경우 동일한 내용도 연결하지 않음',()=>{
 const key='villager:target01',m=order(key,0);
 assert.equal(messagesFor(key,[input(m),answer(m)],[m],{result:'공개 답',at:base})[1].lane,'work');
});
