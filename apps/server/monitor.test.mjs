import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync,rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {category, readVillagerMonitor, monitorSource} from './monitor.mjs';
const now=1797129000000;
test('작업 분류: 진행·대기·확인 필요·최근 상태를 구분',()=>{
 for(const [key,group] of Object.entries({working:'running',running:'running',waiting:'waiting',queued:'waiting',paused:'waiting',blocked:'attention',awaiting_approval:'attention',failed:'attention',interrupted:'attention',unknown:'attention',unrecognized:'attention',idle:'recent',done:'recent'}))assert.equal(category(key),group);
});
test('정상·부분·장애, 활동 목록 비절단, 오래된 중단과 최근 최대치',()=>{
 const entries=[...Array.from({length:250},(_,i)=>({id:'active'+i,status:'working',updatedAt:now})),...Array.from({length:12},(_,i)=>({id:'recent'+i,status:'done',updatedAt:now-i})),{id:'olderror',status:'errored',updatedAt:now-86400001},{id:'newerror',status:'errored',updatedAt:now}];
 const source={checkedAt:now,listed:new Map(entries.map(r=>[r.id,r]))};const r=monitorSource(source,{now});
 assert.equal(r.availability,'online');assert.equal(r.current.length,251);assert.equal(r.recent.length,8);assert(!r.current.some(r=>r.id==='olderror'));
 assert.equal(monitorSource({...source,partial:true},{now}).availability,'partial');assert.deepEqual(monitorSource({reason:'unavailable',checkedAt:now},{now}),{availability:'offline',checkedAt:now});
});
test('대화 목록이 보관·시크릿·임시 세션을 제외한다',()=>{
 const dir=mkdtempSync(join(tmpdir(),'sigren-monitor-'));const path=join(dir,'test.db');
 try{const db=new DatabaseSync(path);db.exec('CREATE TABLE sessions(id,title,status,updated_at,archived_at,incognito,ephemeral,parent_id)');const add=db.prepare('INSERT INTO sessions VALUES(?,?,?,?,?,?,?,NULL)');
 for(const [id,arch,priv,temp] of [['visible',null,0,0],['archived',1,0,0],['private',null,1,0],['temporary',null,0,1]])add.run(id,'테스트','running',now/1000,arch,priv,temp);db.close();
 assert.deepEqual([...readVillagerMonitor({path,now,all:true}).listed.keys()],['visible']);assert.equal(readVillagerMonitor({path:path+'missing',now}).reason,'unavailable');
 {const db2=new DatabaseSync(path);db2.prepare("INSERT INTO sessions VALUES('child1','보조','idle',?,NULL,0,0,'visible')").run(now/1000);db2.close();}
 assert.equal(readVillagerMonitor({path,now,all:true}).listed.get('child1').parent,'visible');
 }finally{rmSync(dir,{force:true,recursive:true})}
});
