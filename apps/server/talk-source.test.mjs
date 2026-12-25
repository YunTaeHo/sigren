import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createOutbox} from './outbox.mjs';
import {createLiveRecent,messagesFor} from './session-recent.mjs';
import {formatVillager} from './villager-message.mjs';
import {presetMessage} from './team-context.mjs';
import {deliveryInfo} from './talk-source.mjs';
import {talkItems} from '../office/src/talkItems.js';

const input=(text,at)=>({role:'user',text,at});
const answer=(text,at)=>({role:'assistant',text,at});
const notice='[시그렌 지켜보기 결과] 동료가 확인했습니다.';
const key='orca:target01';
const order={id:'m1',key,at:1000,doneAt:1010,state:'sent',result:'accepted',text:notice,label:notice};
const req='abcdef12-1111-4222-8333-123456789abc';

for(const provider of ['orca','villager']){
 test(provider+' 기존 기록과 실시간 기록에서 같은 문장을 직접 인용한 차례와 업무 차례를 구분한다',async()=>{
  const target=provider+':target01';
  const internal={...order,key:target,villager:{from:'villager:worker01',kind:'result',body:notice}};
  const human={...internal,id:'m2',at:3000,doneAt:3010,label:null,villager:{from:'human',kind:'instruction'}};
  const orders=[internal,human];
  const wire=m=>{
   const raw=presetMessage(m.text,{key:target,slim:true});
   return provider==='villager'?formatVillager(raw,m.villager):raw;
  };
  let at=0,step=0;
  const rows=()=>[input(wire(internal),1010),answer('업무 답변',1100),input(wire(human),3010),
   {...answer(['시작','진행 중','완료'][step],3100),partial:step<2}];
  const live=createLiveRecent({readVillager:rows,readJournal:rows,orders:()=>orders,now:()=>at});
  let id;
  for(;step<3;step++,at+=1100){
   const messages=(await live(target)).messages;
   assert.deepEqual(messages,messagesFor(target,rows(),orders));
   assert.deepEqual(messages.map(x=>x.source),['work','work','human','human']);
   const {items,work}=talkItems({messages,orders:orders.map(m=>({...m,...deliveryInfo(m)}))});
   assert.deepEqual(work.map(x=>x.h.text),[notice,'업무 답변']);
   assert.equal(items[0].m.text,notice);
   assert.equal(items[1].h.text,rows()[3].text);
   id??=items[1].h.id;assert.equal(items[1].h.id,id);
  }
  const other=await live(provider+':other001');
  assert.ok(other.messages.every(x=>!x.deliveryId&&x.source!=='work'&&x.source!=='human'));
 });
}
test('옛 봉투는 원본·대상·시각이 일치할 때만 내부로 보며 출처 불명은 대화에 보존한다',()=>{
 const wrapped=presetMessage(notice,{key,tokenPath:'/fake/agent-token'});
 const rows=[input(wrapped,1010),answer('내부 처리',1020),input(notice,3010),answer('내 답',3050)];
 const messages=messagesFor(key,rows,[order]);
 assert.deepEqual(messages.map(x=>x.source),['work','work','unknown',undefined]);
 for(const change of [{state:'failed'},{key:'villager:target01'},{doneAt:-80000}]){
  assert.equal(messagesFor(key,[input(notice,1010)],[{...order,...change}])[0].source,'unknown');
 }
});
test('받는 쪽과 전달 기록이 맞는 부탁의 처리 보고만 접고 질문·직접 보고·추가 근거는 보존한다',()=>{
 const watch={target:key,outboxId:order.id,id:req};
 const sent={...order,...deliveryInfo(order,watch)};
 const result='[부탁 abcdef12] 처리했습니다.';
 const report={at:2000,result,why:'첫 근거'};
 const reports=[report,{...report,at:2010},{...report,at:2020,why:'추가 근거'},
  {...report,at:2030,result:'[부탁 abcdef12] 다른 결과'},
  {at:4000,result:'직접 보고',ask:{q:'선택할까요?'}}];
 const messages=messagesFor(key,[input(notice,1010),answer(result,1900),input('문의',3000),answer('직접 보고',3999)],[order]);
 const {items,work}=talkItems({messages,orders:[sent],reports});
 assert.deepEqual(work.filter(x=>x.r).map(x=>x.reasons),[['첫 근거','추가 근거'],['첫 근거']]);
 assert.equal(work.filter(x=>x.h?.role==='assistant').length,0);
 assert.deepEqual(items.map(x=>x.t),['h','r']);
 assert.equal(items.at(-1).r.ask,'선택할까요?');
 assert.equal(deliveryInfo(order,{...watch,target:'villager:target01'}).requestId,undefined);
 assert.equal(talkItems({reports:[report]}).items.length,1);
});
test('동일한 결과 재전달만 묶고 본문 뒤의 근거 차이와 별개 대화는 남긴다',()=>{
 const messages=[answer('완료',1),input('새 요청',2),answer('완료',3)];
 const orders=[notice,notice,notice+' 추가 근거'].map((text,i)=>({...order,...deliveryInfo({...order,text}),id:i,text}));
 const {items,work}=talkItems({orders,messages,reports:[{at:4,result:'완료'}]});
 assert.equal(work.length,2);
 assert.deepEqual(items.map(x=>x.t),['h','h','r']);
});
test('우체통이 같은 문장의 직접 인용이나 400자 뒤 달라진 근거를 버리지 않는다',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'talk-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const box=createOutbox({file:join(dir,'box')});
 const text=notice+'가'.repeat(420);
 await box.add({key,text,villager:{kind:'notice'}});
 await box.add({key,text:text+'새 근거',villager:{kind:'notice'}});
 await box.add({key,text,villager:{from:'human',kind:'instruction'}});
 assert.deepEqual(box.view()[key].map(m=>m.source),['work','work','human']);
});

test('지켜보기 결과 재전달과 같은 처리 답은 한 번만, 달라진 처리 답은 따로 남긴다',()=>{
 const orders=[order,{...order,id:'m2',at:90000,doneAt:90010},{...order,id:'m3',at:180000,doneAt:180010}];
 const rows=orders.flatMap((m,i)=>[input(m.text,m.doneAt),answer(i===2?'다른 확인 결과':'처리 끝',m.doneAt+1)]);
 const {items,work}=talkItems({messages:messagesFor(key,rows,orders),orders:orders.map(m=>({...m,...deliveryInfo(m)}))});
 assert.equal(items.length,0);
 assert.deepEqual(work.map(x=>x.h.text),[notice,'처리 끝','다른 확인 결과']);
});

test('답이 보고와 같아도 공개 중간 답변은 보존하고 질문이 다른 두 보고는 묶지 않는다',()=>{
 const messages=[{...answer('점검',1100),partial:true}];
 const reports=[{at:1101,result:'점검',ask:'시작할까요?'},{at:1102,result:'점검',ask:'끝낼까요?'}];
 const {items}=talkItems({messages,reports});
 assert.equal(items.length,3);
 assert.equal(items[0].h.partial,true);
});

test('일치하지 않는 전달 기록과 실제 인용이 없어진 경우에도 업무로 추정하지 않는다',()=>{
 const raw='[부탁 · villager:worker01에게서] 인용 문장';
 const rows=[input(raw,1000),answer('공개 답',1001)];
 const {items,work}=talkItems({messages:messagesFor(key,rows,[order])});
 assert.deepEqual(items.map(x=>x.h.text),[raw,'공개 답']);
 assert.equal(items[0].h.source,'unknown');
 assert.equal(work.length,0);
});
