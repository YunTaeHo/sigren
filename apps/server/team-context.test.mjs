import test from 'node:test';import assert from 'node:assert/strict';
import {buildTeamContext,presetMessage,PRESETS,createReports,RULES_VER} from './team-context.mjs';
const now=1_800_000_000_000;
const snap={work:{villager:{current:[{id:'research01',label:'실장',group:'waiting',updatedAt:now-48*3600e3},
  {id:'recent0001',label:'일회성',group:'idle',updatedAt:now-1e3},{id:'oneoff0001',label:'지난 일',group:'idle',updatedAt:now-48*3600e3}]}}};
test('팀 맥락: 정규·활동 세션만',()=>{
  const context=buildTeamContext(snap,{now});
  assert.deepEqual(context.sessions.map(session=>session.name),['실장','일회성']);
});
test('버튼은 지금 상태 보고 하나다',()=>{
  assert.deepEqual(PRESETS.map(preset=>preset.id),['any.status']);
});
test('지시문: 확인 명령과 승인 규칙을 포함하고 토큰은 넣지 않는다',()=>{
  const message=presetMessage(PRESETS[0].text,{key:'villager:abcdefg'});
  assert.match(message,/핵심 금지: 승인 전 머지/);
  assert.match(message,/brief\.mjs" villager:abcdefg$/);
  assert.doesNotMatch(message,/token/);
});
test('규칙 무상태 증명: rv 일치 시 rulesRef 생략, rulesCore는 항상 포함, 낡은 rv는 426 거절',async()=>{
  const full=buildTeamContext(snap,{now});
  assert.ok(full.rulesCore&&full.rulesRef&&full.rulesVer===RULES_VER);
  const omit=buildTeamContext(snap,{now,rv:RULES_VER});
  assert.ok(omit.rulesCore);assert.equal(omit.rulesRef,undefined);assert.equal(omit.rules,undefined);
  const stale=buildTeamContext(snap,{now,rv:'r0'});
  assert.equal(stale.staleRules,true);assert.ok(stale.rulesRef&&stale.rulesDiff);
  const {mkdtempSync}=await import('node:fs');const {tmpdir}=await import('node:os');const {join}=await import('node:path');
  const rep=createReports({file:join(mkdtempSync(join(tmpdir(),'rc-')),'r.json'),now:()=>now});
  const badRv=await rep.set({key:'orca:dev1234',rv:'r0',result:'완료'});
  assert.equal(badRv.status,426);assert.equal(badRv.error,'stale_rules');
  const legacySecret=await rep.set({key:'orca:dev1234',result:'키 sk-1234567890abcdef'});
  assert.equal(legacySecret.status,400);assert.equal(legacySecret.error,'secret_detected');
  const noRv=await rep.set({key:'orca:dev1234',result:'정상 보고'});
  assert.equal(noRv.ok,true);assert.equal(noRv.currentRv,RULES_VER);assert.ok(noRv.rulesCore);
  const badG1=await rep.set({key:'orca:dev1234',v:1,kind:'done',status:'ok',goal:'끝',ev:[],unk:[]});
  assert.equal(badG1.status,400);assert.deepEqual(badG1.missing,['ev']);
  const okV1=await rep.set({key:'orca:dev1234',v:1,rv:RULES_VER,kind:'done',status:'ok',re:'abcd1234',goal:'완료 1건',ev:[{t:'cmd',at:'test',out:'1건 통과'}],unk:[]});
  assert.equal(okV1.ok,true);assert.equal(okV1.badge,'claimed');assert.ok(okV1.id.startsWith('orca:dev1234@'));assert.equal(okV1.currentRv,undefined);
  const okAsk=await rep.set({key:'orca:dev5678',v:1,rv:RULES_VER,kind:'done',status:'ok',result:'완료',ask:{q:'지금 반영할까요?'},ev:[{t:'cmd',at:'test',out:'ok'}],unk:[]});
  assert.equal(okAsk.ok,true);
  assert.equal(rep.view()['orca:dev5678'].ask,'지금 반영할까요?');
  const noAsk=await rep.set({key:'orca:dev5678',v:1,rv:RULES_VER,kind:'done',status:'ok',result:'완료2',ev:[{t:'cmd',at:'test',out:'ok'}],unk:[]});
  assert.equal(noAsk.ok,true);
  assert.equal(rep.view()['orca:dev5678'].ask,'');
});

test('맥락의 새 질문과 지난 질문은 구조화 여부와 관계없이 문장이다',async()=>{
  const {mkdtempSync}=await import('node:fs');
  const {tmpdir}=await import('node:os');
  const {join}=await import('node:path');
  const rep=createReports({file:join(mkdtempSync(join(tmpdir(),'ask-')),'r.json'),now:()=>now});
  const key='orca:dev5678';
  for(const ask of ['기존 질문',{q:'새 질문'}])assert.ok((await rep.set({key,result:'확인',ask})).ok);
  const mine=buildTeamContext({reports:rep.view()},{me:key,now}).mine;
  assert.equal(mine.lastReport.ask,'새 질문');
  assert.deepEqual(mine.recentReports.map(r=>r.ask),['새 질문','기존 질문']);
  assert.ok((await rep.set({key,v:1,rv:RULES_VER,kind:'done',status:'ok',result:'근거 확인',ask:{q:'반영할까요?'},ev:[{t:'cmd',at:'test',out:'ok'}],unk:[]})).ok);
  assert.equal(buildTeamContext({reports:rep.view()},{me:key,now}).mine.lastReport.ask,'반영할까요?');
  const old={result:'기록',ask:{q:'보관 질문'},at:now};
  assert.equal(buildTeamContext({reports:{[key]:old}},{me:key,now}).mine.lastReport.ask,'보관 질문');
});

test('손상된 보고 파일(null·배열·비객체 items·깨진 JSON·비객체 항목)도 복구한다',async()=>{
  const {mkdtemp,writeFile,readFile,rm}=await import('node:fs/promises');
  const {tmpdir}=await import('node:os');
  const {join}=await import('node:path');
  const dir=await mkdtemp(join(tmpdir(),'tc-bad-'));
  try{
    const cases=[
      ['null.json','null'],
      ['arr.json','[]'],
      ['items-arr.json','{"items":[]}'],
      ['broken.json','{broken'],
      ['bad-entry.json','{"items":{"orca:bad1234":null,"orca:arr1234":[]}}'],
    ];
    for(const [name,raw] of cases){
      const file=join(dir,name);
      await writeFile(file,raw);
      const rep=createReports({file,now:()=>now});
      const res=await rep.set({key:'orca:dev1234',result:'복구 보고'});
      assert.equal(res.ok,true);
      const disk=JSON.parse(await readFile(file,'utf8'));
      assert.equal(disk.items['orca:dev1234'].result,'복구 보고');
      assert.equal(disk.items['orca:bad1234'],undefined);
      assert.equal(disk.items['orca:arr1234'],undefined);
    }
  }finally{await rm(dir,{recursive:true,force:true});}
});

test('저장 실패 시 메모리에 미저장 보고가 남지 않고 만료 보고도 지워지지 않는다',async()=>{
  const {mkdtemp,mkdir,writeFile,rmdir,rm,readFile}=await import('node:fs/promises');
  const {tmpdir}=await import('node:os');
  const {join}=await import('node:path');
  const dir=await mkdtemp(join(tmpdir(),'tc-fail-'));
  try{
    const file=join(dir,'r.json');
    const oldItem={result:'old',why:'',ask:'',at:now-8*86400000,hist:[]};
    const keepItem={result:'keep',why:'',ask:'',at:now-1000,hist:[]};
    await writeFile(file,JSON.stringify({items:{'orca:old1111':oldItem,'orca:keep111':keepItem}}));
    await mkdir(file+'.tmp');
    let savedCalled=false;
    const rep=createReports({file,now:()=>now,onSaved:()=>{savedCalled=true;}});
    await assert.rejects(()=>rep.set({key:'orca:keep111',result:'unsaved'}),{code:'EISDIR'});
    assert.equal(savedCalled,false);
    assert.equal(rep.view()['orca:keep111'].result,'keep');
    assert.equal(rep.view()['orca:old1111'].result,'old');
    await rmdir(file+'.tmp');
    const retry=await rep.set({key:'orca:keep111',result:'saved'});
    assert.equal(retry.ok,true);
    assert.equal(savedCalled,true);
    const disk=JSON.parse(await readFile(file,'utf8'));
    assert.equal(disk.items['orca:keep111'].result,'saved');
    assert.equal(disk.items['orca:old1111'],undefined);
  }finally{await rm(dir,{recursive:true,force:true});}
});

test('초기 동시 보고와 없는 폴더에서도 모든 보고가 유실 없이 저장된다',async()=>{
  const {mkdtemp,writeFile,readFile,rm}=await import('node:fs/promises');
  const {tmpdir}=await import('node:os');
  const {join}=await import('node:path');
  const dir=await mkdtemp(join(tmpdir(),'tc-race-'));
  try{
    const file=join(dir,'race.json');
    await writeFile(file,JSON.stringify({items:{'orca:base111':{result:'base',why:'',ask:'',at:now-1000,hist:[]}}}));
    const rep=createReports({file,now:()=>now});
    const keys=['orca:dev1111','orca:dev2222','orca:dev3333','orca:dev4444'];
    const results=await Promise.all(keys.map((key,index)=>rep.set({key,result:'r'+index})));
    assert.ok(results.every(item=>item.ok));
    const disk=JSON.parse(await readFile(file,'utf8'));
    assert.deepEqual(Object.keys(disk.items).sort(),['orca:base111',...keys].sort());
    const nested=join(dir,'nested','dir','r.json');
    const nestedRep=createReports({file:nested,now:()=>now});
    assert.equal((await nestedRep.set({key:'orca:dev9999',result:'ok'})).ok,true);
    const nestedDisk=JSON.parse(await readFile(nested,'utf8'));
    assert.equal(nestedDisk.items['orca:dev9999'].result,'ok');
  }finally{await rm(dir,{recursive:true,force:true});}
});

test('외부 검증 대기 중 먼저 커밋된 보고가 유실되지 않고 이력이 이어진다',async()=>{
  const {mkdtemp,readFile,rm}=await import('node:fs/promises');
  const {tmpdir}=await import('node:os');
  const {join}=await import('node:path');
  const dir=await mkdtemp(join(tmpdir(),'tc-check-'));
  try{
    const file=join(dir,'check.json');
    let releaseCheck;
    let enteredCheck;
    const checkEntered=new Promise(resolve=>{enteredCheck=resolve;});
    const checkGate=new Promise(resolve=>{releaseCheck=resolve;});
    const savedEvents=[];
    let tick=now;
    const rep=createReports({
      file,
      now:()=>++tick,
      checkRecord:async()=>{enteredCheck();await checkGate;return {ok:true};},
      onSaved:(key,saved)=>{savedEvents.push({key,result:saved.result,at:saved.at});},
    });
    const firstPromise=rep.set({
      key:'orca:dev1234',v:1,rv:RULES_VER,kind:'done',status:'ok',
      result:'첫 보고',ev:[{t:'cmd',at:'test',out:'ok'}],unk:[],
    });
    await checkEntered;
    const second=await rep.set({key:'orca:dev1234',result:'먼저 저장된 보고'});
    assert.equal(second.ok,true);
    releaseCheck();
    const first=await firstPromise;
    assert.equal(first.ok,true);
    const disk=JSON.parse(await readFile(file,'utf8'));
    assert.equal(disk.items['orca:dev1234'].result,'첫 보고');
    assert.deepEqual(disk.items['orca:dev1234'].hist.map(entry=>entry.result),['먼저 저장된 보고']);
    assert.deepEqual(savedEvents.map(event=>event.result),['먼저 저장된 보고','첫 보고']);
  }finally{await rm(dir,{recursive:true,force:true});}
});
