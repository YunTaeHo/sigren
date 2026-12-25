import test from 'node:test';
import assert from 'node:assert/strict';
import {placeWorkers,rememberWorkers,workerSeats} from './src/worker-seats.js';

const people=keys=>keys.split('').map(key=>({key}));
const keys=seats=>seats.map(person=>person?.key??'-').join('');

test('업무 순서가 뒤집혀도 자리를 지키고 새 상태를 보여 준다',()=>{
  const changed=[{key:'b',zone:'wait'},{key:'a',zone:'idle'}];
  const seats=placeWorkers(changed,true,['a','b']);
  assert.equal(keys(seats),'ab-----');
  assert.equal(seats[1].zone,'wait');
  assert.equal(keys(placeWorkers(changed,false,['a','b'])),'ba-----');
});

test('잠시 빠진 사람도 빈자리 여유가 있으면 원위치로 돌아온다',()=>{
  const district=seats=>({id:'test',workers:seats.flatMap((person,seat)=>person?[{seat,s:person}]:[])});
  rememberWorkers([district(people('abc'))],true);
  const interim=workerSeats('test',people('dca'),true);
  assert.equal(keys(interim),'a-cd---');
  rememberWorkers([district(interim)],true);
  assert.equal(keys(workerSeats('test',people('dcba'),true)),'abcd---');
  assert.equal(keys(workerSeats('other',people('dcba'),true)),'dcba---');
});

test('정원 초과 시 현재 표시할 일곱 명만 겹치지 않게 배치한다',()=>{
  assert.equal(keys(placeWorkers(people('hgfedcba'),true,[...'abcdefg'])),'hbcdefg');
  assert.equal(keys(placeWorkers(people('ab'),true,{})),'ab-----');
});
