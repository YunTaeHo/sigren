import test from 'node:test';
import assert from 'node:assert/strict';
import {crewState,teamRows,teamSummary} from '../office/src/crew-status.js';

test('누락·미지원 값·대신 만든 자리는 상태 미확인, 실제 휴식·진행은 유지',()=>{
  const key='villager:member01';
  const stateOf=session=>crewState(session).state;
  assert.equal(stateOf(undefined),'unk');
  assert.equal(stateOf({key,status:'unrecognized',group:'attention'}),'unk');
  assert.equal(stateOf({key,status:'idle',synth:true}),'unk');
  assert.equal(stateOf({key,status:'idle'}),'unk');
  assert.equal(stateOf({key,status:'done',group:'recent'}),'idle');
  assert.equal(stateOf({key,status:'working',group:'running'}),'work');
  assert.equal(stateOf({key,status:'failed',group:'attention'}),'stuck');
});
test('미확인이던 사람이 실제 상태값을 받으면 바로 그 상태로 바뀐다',()=>{
  const steps=[undefined,{status:'unrecognized',group:'attention'},{status:'running',group:'running'},{status:'idle',group:'recent'}];
  assert.deepEqual(steps.map(step=>crewState(step).state),['unk','unk','work','idle']);
});
test('실제 상태값으로만 구분',()=>{
  assert.deepEqual(crewState({status:'working',group:'running'}),{state:'work',why:''});
  assert.deepEqual(crewState({status:'running',group:'running'}),{state:'work',why:''});
  assert.deepEqual(crewState({status:'waiting',group:'waiting'}),{state:'wait',why:''});
  assert.deepEqual(crewState({status:'awaiting_approval',group:'attention'}),{state:'wait',why:'승인 대기'});
  assert.deepEqual(crewState({status:'paused',group:'waiting'}),{state:'wait',why:'일시정지'});
  assert.deepEqual(crewState({status:'blocked',group:'attention'}),{state:'stuck',why:'막힘'});
  assert.deepEqual(crewState({status:'failed',group:'attention'}),{state:'stuck',why:'오류'});
  assert.deepEqual(crewState({status:'done',group:'recent'}),{state:'idle',why:''});
  assert.deepEqual(crewState({status:'idle',group:'recent'}),{state:'idle',why:''});
  assert.deepEqual(crewState({status:'idle'}),{state:'unk',why:''}); // 목록 밖 자리(group 없음)
});
test('이유를 짐작하지 않는다: 모르는 값은 이유 없이, unknown은 확인 안 됨',()=>{
  assert.deepEqual(crewState({status:'weird',group:'attention',updatedAt:1}),{state:'unk',why:''});
  assert.deepEqual(crewState({status:'unrecognized',group:'attention'}),{state:'unk',why:''});
  assert.deepEqual(crewState({status:'unknown',group:'attention',updatedAt:1}),{state:'unk',why:''});
});
test('다른 팀: 일이 있는 팀만 팀별 개수, 멈춤 먼저, 시그렌·보관함 제외',()=>{
  const S=(team,status,group,extra={})=>({team,status,group,...extra});
  const rows=teamRows({sessions:[
    S('dev','working','running'),S('dev','failed','attention'),S('dev','failed','attention'),
    S('cs','waiting','waiting'),S('qa','done','recent'),S('sigren','blocked','attention'),S('archive','failed','attention'),
    S('safety','blocked','attention'),S('safety','failed','attention'),
  ]});
  assert.deepEqual(rows.map(r=>r.id),['dev','safety','cs']);
  assert.deepEqual(rows[0].parts.map(p=>p.text),['멈춤 2 · 오류','진행 1']);
  assert.deepEqual(rows[1].parts.map(p=>p.text),['멈춤 2 · 막힘 1, 오류 1']); // 이유가 갈리면 확인된 수만
  assert.deepEqual(rows[2].parts.map(p=>p.text),['응답 대기 1']);
  assert.deepEqual(teamRows({sessions:[S('qa','done','recent')]}),[]);
});

test('다른 팀: 빈 목록은 상태 미확인, 실제로 쉬는 팀만 있으면 모두 쉬는 중',()=>{
  assert.deepEqual(teamSummary({sessions:[]}),{rows:[],known:false});
  assert.deepEqual(teamSummary({}),{rows:[],known:false});
  assert.deepEqual(teamSummary({sessions:[{team:'safety',status:'done',group:'recent'}]}),{rows:[],known:true});
  // 목록 밖 자리만 있는 경우도 자료 없음
  const ph=teamSummary({sessions:[{team:'safety',status:'idle',synth:true},{team:'cs',status:'idle'}]});
  assert.equal(ph.known,false);assert.deepEqual(ph.rows.map(r=>r.parts.map(p=>p.text)),[['상태 미확인 1'],['상태 미확인 1']]);
});
test('다른 팀: 일부만 이유가 확인되면 그 수만 표시',()=>{
  const r=teamRows({sessions:[{team:'safety',status:'failed',group:'attention'},{team:'safety',status:'weird2',group:'attention'},{team:'safety',status:'blocked',group:'attention'}]});
  // weird2는 미확인으로 따로, 멈춤 2명 중 오류 1·막힘 1
  assert.deepEqual(r[0].parts.map(p=>p.text),['멈춤 2 · 막힘 1, 오류 1','상태 미확인 1']);
  const one=teamRows({sessions:[{team:'cs',status:'paused',group:'waiting'},{team:'cs',status:'waiting',group:'waiting'}]});
  assert.deepEqual(one[0].parts.map(p=>p.text),['응답 대기 2 · 일시정지 1']); // 한 명만 이유 확인 → 전원으로 오인 안 함
  const all=teamRows({sessions:[{team:'cs',status:'paused',group:'waiting'},{team:'cs',status:'suspended',group:'waiting'}]});
  assert.deepEqual(all[0].parts.map(p=>p.text),['응답 대기 2 · 일시정지']);
});
