import test from 'node:test';
import assert from 'node:assert/strict';
import {doingLine} from '../office/src/doing.js';

const crew=[
  {key:'orca:aaaa1111',provider:'orca',workspace:'sigren-pm',name:'[시그렌][PM] 시그렌 PM'},
  {key:'orca:bbbb2222',provider:'orca',workspace:'sigren-dev',name:'[시그렌][개발] 시그렌 개발'},
  {key:'villager:Session000000001',provider:'villager',name:'[시그렌][UI·UX] 화면 설계'},
  {key:'villager:Session000000002',provider:'villager',name:'[시그렌][디자인] 3D 모델러'},
];
test('일하는 중인 제작팀은 정확히 「확인 안 됨」이거나 빈칸일 때만 「일하는 중」',()=>{
  for(const s of crew)for(const doing of ['확인 안 됨','  확인 안 됨 ','',null,undefined])
    for(const max of [52,46,34])assert.equal(doingLine({...s,zone:'work',doing},max),'일하는 중',`${s.name} ${doing}`);
});
test('실제 업무명은 그대로, 업무명 속 「확인 안 됨」 단어도 그대로',()=>{
  assert.equal(doingLine({...crew[1],zone:'work',doing:'반영 결과 확인 중'},52),'반영 결과 확인 중');
  assert.equal(doingLine({...crew[2],zone:'work',doing:'제작팀 표시가 확인 안 됨으로 나오는 문제 고치는 중'},52),'제작팀 표시가 확인 안 됨으로 나오는 문제 고치는 중');
});
test('쉬는 제작팀과 다른 팀은 바꾸지 않는다',()=>{
  for(const s of crew)assert.equal(doingLine({...s,zone:'idle',doing:'확인 안 됨'},52),'');
  const other={key:'villager:Session000000006',provider:'villager',name:'[Staff][PM] AI PM',zone:'work'};
  assert.equal(doingLine({...other,doing:'확인 안 됨'},52),'확인 안 됨');
  assert.equal(doingLine({...other,doing:''},52),'');
  const orcaDev={key:'orca:x',provider:'orca',workspace:'project',name:'리뷰 봇',zone:'work'};
  assert.equal(doingLine({...orcaDev,doing:'확인 안 됨'},52),'확인 안 됨');
});
