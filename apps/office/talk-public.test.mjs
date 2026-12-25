import test from 'node:test';
import assert from 'node:assert/strict';
import {talkChannels} from './src/talk-channels.js';
import {recentPage,olderPage} from './src/talk-pages.js';
const answer=(id,at,text,extra={})=>({id,at,text,role:'assistant',lane:'direct',...extra});
const reports=Array.from({length:20},(_,i)=>({at:2000+i,result:'같은 보고'}));
const orders=Array.from({length:13},(_,i)=>({id:'o'+i,resultId:'w'+i,at:1010+i,source:'work',state:'sent',text:'INTERNAL'}));
test('실제 보고만 접수 시각별 한 건씩, 지켜보기 13건은 원문 없이 분리',()=>{
 const messages=orders.map(m=>({role:'user',lane:'work',deliveryId:m.id,text:m.text,at:m.at}));
 for(const r of reports)messages.push(answer('r'+r.at,r.at+10,r.result,{lane:'report',reportAt:r.at}));
 const t=talkChannels({orders,reports:[...reports,reports[0]],messages});
 assert.equal(t.results.length,20);assert.equal(t.automatic.length,13);assert.equal(t.timeline.length,20);
 assert.ok(t.results.every(x=>x.times.length===1&&x.times[0]===x.at));assert.doesNotMatch(JSON.stringify(t),/INTERNAL/);
});
test('공개 답과 보고 연결은 서버 근거만 사용, 미확인 진행 답은 평문으로 유지',()=>{
 const messages=[answer('1',100,'직접 인용',{role:'user'}),answer('2',110,'Partial',{partial:true}),answer('3',120,'공개 중간'),answer('4',130,'INTERNAL',{lane:'work'}),answer('5',140,'public final',{source:'work',reportAt:141}),answer('6',150,'같은 말',{lane:'unknown',partial:true}),answer('7',160,'INTERNAL',{private:true})];
 const t=talkChannels({messages,reports:[{at:141,result:'public final'},{at:142,result:'INTERNAL',internal:true}]});
 assert.deepEqual(t.chat.map(x=>x.h?.text??x.text),['직접 인용','Partial','공개 중간','public final','같은 말']);assert.equal(t.chat.at(-1).partial,true);
 assert.equal(t.results.length,1);assert.equal(t.timeline.filter(x=>x.t==='r').length,1);assert.doesNotMatch(JSON.stringify(t),/INTERNAL/);
});
test('이전 기록과 live 겹침, 동일 시각 순번, 완료 답 교체, 마지막 커서 유지',()=>{
 const a=answer('a',10,'과거',{seq:1}),b=answer('b',10,'중간',{seq:2,partial:true});
 const page=recentPage(null,{messages:[b],nextBefore:'a&b'});
 const prev=olderPage(page,{messages:[a,b],nextBefore:null},'a&b');
 const final=recentPage(prev,{messages:[{...b,text:'완료',partial:false}],nextBefore:'새 커서'});
 assert.equal(final.nextBefore,null);assert.deepEqual(final.messages.map(m=>m.text),['과거','완료']);
});
test('AI 전달은 발송·요청 연결을 확인하고 직접 공개 답은 같은 말이어도 지우지 않는다',()=>{
 const sent={source:'work',state:'sent',requestId:'abcdef12-99',at:1,id:'d'};
 const r={at:30,result:'[부탁 abcdef12] 내부용'};
 assert.equal(talkChannels({reports:[r],orders:[sent]}).results.length,0);
 for(const order of [{...sent,state:'failed'},{...sent,requestId:'other'}])assert.equal(talkChannels({reports:[r],orders:[order]}).results.length,1);
 const messages=[answer('a',10,'직접 결과',{reportAt:30}),answer('b',20,'그 다음 말')];
 const t=talkChannels({orders:[sent],messages,reports:[{...r,result:'직접 결과',re:sent.requestId}]});
 assert.deepEqual(t.timeline.map(x=>x.t),['h','r','h']);
});
test('미확인 두 질문과 답은 시간순 평문으로 한 번만, 직접 인용은 유지',()=>{
 const row=(n,text,extra)=>answer(String(n),n,text,{lane:'unknown',...extra});
 const messages=[row(4,'두 번째 답'),row(1,'[요청] 이게 맞나요?',{role:'user',files:['NO_LOAD']}),row(2,'[결과] 맞습니다'),row(3,'보낸 쪽: 이 표현은?',{role:'user'}),row(5,'[시그렌 지켜보기 결과] 인용',{lane:'direct'})];
 const t=talkChannels({messages:recentPage(null,{messages:[...messages,messages[0]]}).messages});
 assert.deepEqual(t.timeline.map(x=>x.role||x.t),['user','assistant','user','assistant','h']);
 assert.doesNotMatch(JSON.stringify(t),/NO_LOAD/);
});
test('미확인 기계 안내·비공개·민감정보·내부 업무는 노출하지 않는다',()=>{
 const rows=[{resultId:'r'},{isPrivate:true},{internal:true},{channel:'analysis'},{source:'work'},{type:'tool'},{sensitive:true},{visible:false},{role:'system'},...['[요청] 시험\n보낸 쪽: 모의','[부탁 · 테스트에게서] 안내','[시그렌 지켜보기 결과] 자동','먼저 node "brief.mjs"','password: mock','<analysis>'].map(text=>({text}))];
 const t=talkChannels({messages:rows.map((x,i)=>answer(String(i),100+i,'비노출',{lane:'unknown',...x}))});
 assert.deepEqual(t.timeline,[]);
});
