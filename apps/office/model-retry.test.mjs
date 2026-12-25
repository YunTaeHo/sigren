import test from 'node:test';
import assert from 'node:assert/strict';
import {LOAD_RETRY_DELAYS,addLoadRetry,createFailedModels} from './src/model-retry.js';

const runNow=(milliseconds,action)=>action();

function loaderFailing(failures){
  const calls=[];
  return {
    calls,
    load(url,onLoad,onProgress,onError){
      calls.push(url);
      if(calls.length<=failures)return onError(new Error('끊김'));
      onLoad('모델');
    },
  };
}

function loadWith(loader){
  const seen={loaded:[],errors:[],gaveUp:[],waits:[]};
  const wait=(milliseconds,action)=>{seen.waits.push(milliseconds);action();};
  addLoadRetry(loader,{wait,onGiveUp:url=>seen.gaveUp.push(url)});
  loader.load('/models/castle.glb',model=>seen.loaded.push(model),undefined,error=>seen.errors.push(error));
  return seen;
}

test('두 번 끊긴 모델은 오류를 알리지 않고 다시 불러온다',()=>{
  const seen=loadWith(loaderFailing(2));
  assert.deepEqual(seen.loaded,['모델']);
  assert.deepEqual(seen.errors,[]);
  assert.deepEqual(seen.waits,LOAD_RETRY_DELAYS.slice(0,2));
});

test('계속 실패하면 정한 횟수에서 멈추고 한 번만 알린다',()=>{
  const loader=loaderFailing(Infinity);
  const seen=loadWith(loader);
  assert.equal(loader.calls.length,LOAD_RETRY_DELAYS.length+1);
  assert.equal(seen.errors.length,1);
  assert.deepEqual(seen.gaveUp,['/models/castle.glb']);
});

test('같은 불러오기 도구에 여러 번 붙여도 다시 시도는 한 겹이다',()=>{
  const loader=loaderFailing(Infinity);
  for(let count=0;count<5;count+=1)addLoadRetry(loader,{wait:runNow});
  loader.load('/models/castle.glb',()=>{},undefined,()=>{});
  assert.equal(loader.calls.length,LOAD_RETRY_DELAYS.length+1);
});

test('다시 시도할 때 실패한 모델을 모두 비우고 다시 받는 중인 것은 건드리지 않는다',()=>{
  const cleared=[];
  const failedModels=createFailedModels(path=>cleared.push(path));
  ['castle','tree','rock'].forEach(failedModels.addPath);
  failedModels.clear();
  failedModels.clear();
  assert.deepEqual(cleared,['castle','tree','rock']);
});

test('모델 오류만 다시 시도 대상이고 불러오는 중 신호와 코드 오류는 아니다',()=>{
  const failedModels=createFailedModels(()=>{});
  const loadError=new Error('끊김');
  const pending=Promise.resolve();
  failedModels.addError(loadError);
  failedModels.addError(pending);
  assert.equal(failedModels.isFailure(loadError),true);
  assert.equal(failedModels.isFailure(pending),false);
  assert.equal(failedModels.isFailure(new Error('코드 오류')),false);
});
