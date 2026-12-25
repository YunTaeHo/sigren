import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {readVillagerMonitor} from './monitor.mjs';
import {createPersonalConnect} from './personal-connect.mjs';
import {createOwnerStore} from './owner-profile.mjs';
import {writeRuntimeBrief} from './runtime-brief.mjs';
import {deliveryWire} from './delivery-document.mjs';

const temp=()=>mkdtemp(join(tmpdir(),'sigren-real-shape-'));

test('명령으로 만든 대화(ephemeral=1)는 이 마을이 만든 것만 목록에 나온다',async()=>{
  const path=join(await temp(),'state.db');
  const db=new DatabaseSync(path);
  db.exec('CREATE TABLE sessions(id,title,status,updated_at,archived_at,incognito,ephemeral,parent_id)');
  const add=db.prepare('INSERT INTO sessions VALUES(?,?,?,?,?,?,?,?)');
  add.run('own_head_01','실장','idle',100,null,0,1,null);
  add.run('other_tmp_01','남의 임시 대화','idle',100,null,0,1,null);
  db.close();
  assert.deepEqual([...readVillagerMonitor({path,all:true}).listed.keys()],[]);
  assert.deepEqual([...readVillagerMonitor({path,all:true,ownIds:new Set(['own_head_01'])}).listed.keys()],['own_head_01']);
});

test('지워진 대화는 연결 전으로 되돌리고, 확인하지 못하면 그대로 둔다',async()=>{
  const ownerStore=createOwnerStore(await temp());
  await ownerStore.save({name:'서연',configured:true,teamHeads:{staff:'gone_head_01',research:'keep_head_01',qa:'unsure_head_01'}});
  const connect=createPersonalConnect({ownerStore,run:async()=>({stdout:'{}'}),sessionExists:id=>id.startsWith('gone')?false:id.startsWith('unsure')?null:true});
  assert.deepEqual(await connect.pruneMissingHeads(),['staff']);
  assert.deepEqual((await ownerStore.load()).teamHeads,{research:'keep_head_01',qa:'unsure_head_01'});
});

test('AI가 부르는 확인 명령은 기록 폴더의 열쇠와 실제 포트를 쓴다',async()=>{
  const dir=await temp();
  await writeRuntimeBrief(dir,48499);
  const body=await readFile(join(dir,'brief.mjs'),'utf8');
  assert.match(body,/127\.0\.0\.1:48499/);
  assert.ok(body.includes(join(dir,'agent-token')));
  assert.ok(deliveryWire({key:'villager:own_head_01',id:'11111111-1111-1111-1111-111111111111',documentKind:'notice'}).includes(join(dir,'brief.mjs')));
});

test('출처 태그는 빼고 글은 남긴다',async()=>{
  const {villagerRow}=await import('./session-recent.mjs');
  const row={seq:1,at:1,kind:'message',body:JSON.stringify({message:{role:'assistant',stopReason:'stop',content:[{type:'text',text:'시간: <citation refs="a1">09:00~21:00</citation>.'}]}})};
  assert.equal(villagerRow(row,()=>[]).text,'시간: 09:00~21:00.');
});
