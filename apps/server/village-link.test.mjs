import test from 'node:test';
import assert from 'node:assert/strict';
import {jobOf,cleanAsk} from '../office/src/village-list.js';
test('받은 일·최근 보고 한 줄',()=>{
  const K='villager:AAAAAAAA',PM='orca:00000000-0000-4000-8000-000000000004';
  const model={names:{[PM]:'[시그렌][PM] 시그렌 PM'},outbox:{[K]:[
    {text:'[부탁 · '+PM+'에게서] [요청] 이름표 좌우 잘림 보완. 별건으로 하나 더',source:'work',state:'sent',at:10},
    {text:'[시그렌 지켜보기 결과] 누구의 결과',source:'work',state:'sent',at:20},
    {text:'실패한 지시',source:'human',state:'failed',at:30}]},reports:{[K]:{at:5,result:'[부탁 1234abcd] 예전 결과'}}};
  const j=jobOf(K,model);
  assert.equal(j.ask.text,'이름표 좌우 잘림 보완');assert.equal(j.ask.reported,false);assert.match(j.ask.from,/시그렌 PM/);
  assert.equal(j.rep.text,'예전 결과');
  model.reports[K].at=11;assert.equal(jobOf(K,model).ask.reported,true);
  model.outbox[K].push({text:'한국말로 해줘',source:'human',state:'sent',at:40});assert.equal(jobOf(K,model).ask.from,'대표님');
  assert.equal(jobOf('villager:ZZZZZZZZ',model),null);assert.equal(cleanAsk('[지시] [대표님 1/2] 맵 다듬기'),'맵 다듬기');
});
