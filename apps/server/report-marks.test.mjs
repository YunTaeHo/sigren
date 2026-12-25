import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,readFile,mkdir,rm,writeFile} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {createReportMarks} from './report-marks.mjs';
import {buildModel} from '../office/src/model.js';

test('보고 읽음: 뒤 보고를 읽어도 앞 보고는 안 읽음, 두 번 눌러도 같음, 나중에 보기 따로',async()=>{
  const f=join(await mkdtemp(join(tmpdir(),'rm-')),'m.json');const m=createReportMarks(f);
  const a='villager:abc@1797760000000',b='villager:abc@1797760100000';
  const r1=await m.set(b,{read:true});const r2=await m.set(b,{read:true});
  assert.equal(r1.mark.read,r2.mark.read);
  assert.equal((await m.all())[a],undefined);
  await m.set(a,{later:true});assert.ok((await m.all())[a].later);assert.equal((await m.all())[a].read,undefined);
  await m.set(a,{later:false});assert.equal((await m.all())[a],undefined);
  assert.equal((await m.set('bad id',{read:true})).error,'invalid');
  assert.ok(JSON.parse(await readFile(f,'utf8')).marks[b].read);
  assert.ok((await createReportMarks(f).all())[b].read);
});

async function fixture(t){
  const dir=await mkdtemp(join(tmpdir(),'sigren-marks-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const file=join(dir,'marks.json');
  const at=1797760000000,key='villager:fake1234',id=key+'@'+at;
  const reports={[key]:{at,result:'가짜 보고',ask:'질문',hist:[{at:at-1,result:'앞 보고'}]}};
  const clock={time:at+100};
  const now=()=>clock.time;
  const open=()=>createReportMarks(file,{now,reports:()=>reports});
  const migrate={migrate:[{kind:'seen',key,at}]};
  return {file,at,key,id,reports,clock,open,m:open(),migrate};
}

test('동시 복구와 안 읽음 유지, 나중에 보기, 재시작 뒤 재이관',async t=>{
  const {m,open,id,at,key,migrate}=await fixture(t);
  const prev=key+'@'+(at-1);
  await Promise.all([m.update(migrate),m.update(migrate)]);
  assert.deepEqual(await m.all(),{});
  assert.equal((await m.snapshot()).legacy[id],true);
  const resolve=(ids,read)=>m.update({kind:'resolveLegacy',ids,read});
  await Promise.all([resolve([id],false),m.set(prev,{later:true}),resolve([id,prev],true)]);
  assert.equal((await m.all())[id],undefined);
  assert.deepEqual(Object.keys((await m.all())[prev]),['later']);
  await m.set(prev,{later:false});
  const restarted=open();
  await restarted.update(migrate);
  assert.deepEqual((await restarted.snapshot()).legacy,{});
  await restarted.set(id,{read:true});
  assert.ok((await restarted.all())[id].read);
  await restarted.update({kind:'resolveLegacy',ids:[id],read:false});
  assert.ok((await restarted.all())[id].read);
});

test('옛 표시 우선, 조건부 복원 뒤 수동 해제, 재전송·동시 변경·잘못된 묶음',async t=>{
  const {m,file,id,at,key,migrate}=await fixture(t);
  const prev=key+'@'+(at-1);
  await writeFile(file,JSON.stringify({marks:{[prev]:{later:at}}}));
  await m.update(migrate);
  assert.deepEqual((await m.snapshot()).legacy,{[id]:true});
  const restore={kind:'resolveLegacy',ids:[id],read:true};
  await m.update(restore);
  assert.ok((await m.all())[id].read);
  await m.set(id,{read:false});
  await m.update(restore);
  assert.equal((await m.all())[id],undefined);
  await Promise.all([m.update({ids:[id],read:true},'retry-1'),m.set(id,{later:true})]);
  await m.set(id,{read:false});
  await m.update({ids:[id],read:true},'retry-1');
  assert.equal((await m.update({ids:[id,'bad'],read:true})).error,'invalid');
  assert.deepEqual(Object.keys((await m.all())[id]),['later']);
});

test('저장 실패·손상 파일은 덮어쓰지 않고 재시도 가능',async t=>{
  const {m,id,file,open}=await fixture(t);
  await mkdir(file+'.tmp');
  await assert.rejects(m.set(id,{read:true}));
  assert.deepEqual(await m.all(),{});
  await rm(file+'.tmp',{recursive:true});
  await m.set(id,{read:true});
  assert.ok((await open().all())[id].read);
  await writeFile(file,'{bad');
  await assert.rejects(open().set(id,{later:true}));
  assert.equal(await readFile(file,'utf8'),'{bad');
});

test('이름표의 새 보고 표시는 읽음과 읽음 해제를 바로 따른다',async t=>{
  const {m,reports,key,id,clock}=await fixture(t);
  const snap={reports,work:{villager:{current:[{id:'fake1234',label:'시험'}]}}};
  const unread=async()=>buildModel(snap,clock.time,{marks:await m.all()}).sessions.find(session=>session.key===key).unread;
  assert.equal(await unread(),true);
  await m.set(id,{read:true});
  assert.equal(await unread(),false);
  await m.set(id,{read:false});
  assert.equal(await unread(),true);
});

test('물음 확인은 읽음과 독립이고, 없앤 방문·업무 표시는 저장하지 않는다',async t=>{
  const {m,id,at}=await fixture(t);
  await m.update({kind:'confirm',ids:['ask:'+id,'card:fake']});
  await m.update({migrate:[{kind:'visit',key:'fake',at},{kind:'task',key:'fake-task',at}]});
  const saved=await m.snapshot();
  assert.deepEqual(Object.keys(saved.confirmed),['ask:'+id]);
  assert.deepEqual(saved.marks,{});
  assert.deepEqual(Object.keys(saved),['marks','legacy','confirmed','serverAt']);
});
