import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createReports,presetMessage,RULES_VER} from './team-context.mjs';
import {createWatches,handoffView} from './watches.mjs';
import {applyLivePatch,reportDelta} from '../../shared/protocol/msg-v1.js';
import {createProtocolMetrics} from './protocol-metrics.mjs';

async function sandbox(t){
 const dir=await mkdtemp(join(tmpdir(),'sigren-protocol-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 return dir;
}
const key='orca:agent111',to='villager:agent222';
test('보고가 저장되고 구조화 질문은 문구 그대로 남는다',async t=>{
 const file=join(await sandbox(t),'reports.json');
 const store=createReports({file});
 const samples=[{key,result:'끝',why:'근거'},{key,v:1,kind:'done',status:'ok',result:'끝',ask:{q:'지금 반영할까요?'},ev:[{t:'cmd',at:'test',out:'ok'}],unk:[]}];
 for(const sample of samples)assert.ok((await store.set(sample)).ok);
 assert.equal(store.view()[key].ask,samples[1].ask.q);
 assert.equal((await store.set({...samples[1],ask:''})).status,400);
 assert.ok((await store.set({...samples[1],ask:undefined})).ok);
 assert.equal(store.view()[key].ask,'');
 const slim=presetMessage('일',{key});
 assert.ok(Buffer.byteLength(slim)<260);
 assert.match(slim,/핵심 금지.*머지.*배포.*발송.*비용.*운영DB.*비밀.*질문창/);
 const helper=await readFile(new URL('./brief.mjs',import.meta.url),'utf8');
 assert.match(helper,/"ask":\{"q":/);
});
test('한 건, 여러 건, 만료, 누락 후 복구 및 기존 화면 호환',async t=>{
 let now=1;
 const store=createReports({file:join(await sandbox(t),'reports.json'),now:()=>now++});
 await store.set({key:to,result:'다른 사람'});
 const snapshot=()=>structuredClone(store.view());
 let state=applyLivePatch(null,'full',{bootId:'s',seq:1,data:{reports:snapshot()}});
 const step=()=>{
  const before=state.data.reports;
  const delta=reportDelta(before,snapshot());
  state=applyLivePatch(state,'patch',JSON.parse(JSON.stringify({bootId:'s',seq:state.seq+1,rev:{reports:state.seq},reportDelta:1,patch:{reports:delta}})));
  assert.deepEqual(state.data.reports,snapshot());
  return delta;
 };
 for(let i=0;i<24;i++){
  await store.set({key,result:'진행 '+i,v:1,kind:'prog',unk:[],re:'id'});
  const delta=step();
  assert.deepEqual(Object.keys(delta),[key]);
  assert.ok(!('hist' in delta[key]));
 }
 assert.equal(state.data.reports[key].hist.length,19);
 await store.set({key,result:'빠른 변경'});
 await store.set({key,result:'다음 변경'});
 assert.equal(step()[key].hist.length,19);
 now+=8*86400000;
 await store.set({key,result:'유지'});
 assert.equal(step()[to],null);
 assert.equal(applyLivePatch(state,'patch',{bootId:'s',seq:state.seq+2}).needFull,true);
 assert.deepEqual(applyLivePatch(state,'patch',{bootId:'s',seq:state.seq+1,patch:{reports:{}}}).data.reports,{});
});
test('구조화 부탁은 금지·기준·선택지를 전달하고 응답 re를 연결한다',async t=>{
 const sent=[],woke=[];
 let report,now=10;
 const w=createWatches({file:join(await sandbox(t),'watch.json'),now:()=>now++,send:async(...args)=>sent.push(args),wake:async(...args)=>woke.push(args),reportOf:()=>report});
 const req={v:1,kind:'ask',src:key,dst:to,goal:'검사',ban:['merge'],do:['실행'],ref:['근거'],accept:'전부 통과',unk:[],ask:{q:'선택',opts:['하나'],rec:0}};
 assert.equal((await w.add({...req,ask:'질문'})).status,400);
 assert.equal((await w.add({...req,do:['Bearer '+'x'.repeat(25)]})).error,'secret_detected');
 assert.equal((await w.add({...req,to:key})).status,400);
 const r=await w.add(req);
 assert.ok(r.id);
 assert.equal((await w.add(req)).id,r.id);
 assert.equal(sent.length,1);
 assert.match(sent[0][1],/전부 통과[\s\S]*머지 금지[\s\S]*추천 하나/);
 assert.equal(handoffView(await w.all(),to).in[0].msgV1.goal,'검사');
 assert.ok((await w.add({kind:'ack',key:to,id:r.id})).ok);
 report={re:r.id,at:now++,result:'결과'};
 await w.tick();
 assert.equal(woke.length,1);
 assert.ok((await w.add({key,to,kind:'ask',text:'기존 방식'})).ok);
});
test('계측은 내용이나 키 없이 버전과 바이트만 기록한다',()=>{
 const protocolMetric=createProtocolMetrics();
 assert.equal(protocolMetric('context',RULES_VER,null,200,100).rvPct,100);
 const next=protocolMetric('context',null,null,200,25);
 assert.equal(next.rvPct,50);
 assert.equal(next.totalBytes,125);
 assert.equal(protocolMetric('ask','old',1,426,20).accepted,0);
 assert.equal(protocolMetric('ask',null,null,200,20).msgV1Pct,0);
 assert.equal(protocolMetric('ask',RULES_VER,1,200,20).msgV1Pct,50);
 assert.equal(protocolMetric('ask','old',1,426,20).rv,'stale');
 assert.equal(protocolMetric('report',null,1,200,20).msgV1,true);
});
