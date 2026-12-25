import test from 'node:test';
import assert from 'node:assert/strict';
import {liveUrl,runWhileVisible} from './visible-stream.js';

function fakePage(hidden){
  const page=new EventTarget();
  page.hidden=hidden;
  page.show=isShown=>{
    page.hidden=!isShown;
    page.dispatchEvent(new Event('visibilitychange'));
  };
  return page;
}

function countConnections(page){
  const count={open:0,started:0};
  const finish=runWhileVisible(()=>{
    count.open++;
    count.started++;
    return ()=>count.open--;
  },page);
  return {count,finish};
}

test('숨은 탭은 연결을 놓고 다시 보이면 하나만 잇는다',()=>{
  const page=fakePage(false);
  const {count,finish}=countConnections(page);
  assert.equal(count.open,1);
  page.show(false);
  page.show(false);
  assert.equal(count.open,0);
  page.show(true);
  page.show(true);
  assert.deepEqual(count,{open:1,started:2});
  finish();
  page.show(true);
  assert.deepEqual(count,{open:0,started:2});
});

test('숨은 채로 열린 탭은 처음 보일 때 연결한다',()=>{
  const page=fakePage(true);
  const {count}=countConnections(page);
  assert.equal(count.started,0);
  page.show(true);
  assert.equal(count.open,1);
});

test('다시 이을 때는 마지막으로 받은 다음부터 달라고 한다',()=>{
  assert.equal(liveUrl(null,false),'/api/live?reports=delta');
  assert.equal(liveUrl({bootId:'a b',seq:0},false),'/api/live?reports=delta&after=a%20b%3A0');
  assert.equal(liveUrl({bootId:'a',seq:3},true),'/api/live?reports=delta&full=1');
});
