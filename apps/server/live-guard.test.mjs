import test from 'node:test';import assert from 'node:assert/strict';import {createStageGuard} from './live-guard.mjs';
const keep=async fn=>{const t=setInterval(()=>{},5);try{return await fn();}finally{clearInterval(t);}};
test('끝나지 않는 단계는 이름을 남기고 제한 시간 뒤 풀린다',()=>keep(async()=>{
 const seen=[];const stage=createStageGuard({onTimeout:n=>seen.push(n),defaultMs:15});
 await assert.rejects(stage('회의',()=>new Promise(()=>{})),{code:'STAGE_TIMEOUT',stage:'회의'});assert.deepEqual(seen,['회의']);
}));
test('한 번 걸려도 다음 갱신은 계속된다',()=>keep(async()=>{
 const stage=createStageGuard({defaultMs:15});let busy=false,n=0;const sent=[];
 const push=async()=>{if(busy)return;busy=true;try{sent.push(await stage('조회',()=>++n===1?new Promise(()=>{}):n));}catch{}finally{busy=false;}};
 await push();await push();assert.deepEqual(sent,[2]);
}));
test('정상 결과와 원래 오류는 그대로 전달한다',()=>keep(async()=>{
 const seen=[];const stage=createStageGuard({onTimeout:n=>seen.push(n),defaultMs:50});
 assert.equal(await stage('a',async()=>7),7);await assert.rejects(stage('b',()=>{throw Error('원래 오류');}),/원래 오류/);
 await new Promise(r=>setTimeout(r,70));assert.deepEqual(seen,[]);
}));
