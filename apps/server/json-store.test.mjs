import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,stat,rm,mkdir,rmdir,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createJsonStore} from './json-store.mjs';

async function fixture(t){
 const dir=await mkdtemp(join(tmpdir(),'json-store-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 return join(dir,'items.json');
}

test('동시 첫 읽기 공유, 저장 중 이전 값 유지, 교체 실패 뒤 다음 저장에 실패분 없음',async t=>{
 const file=await fixture(t);
 await writeFile(file,'{"version":1,"items":{"old":1},"extra":2}');
 const s=createJsonStore({file,initial:{items:{}},mode:0o600});
 const rows=await Promise.all(Array.from({length:20},()=>s.load()));
 assert.equal(new Set(rows).size,1);
 await rm(file);await mkdir(file);
 await assert.rejects(s.update(d=>{d.items.failed=1;}));
 assert.deepEqual((await s.load()).items,{old:1});
 await rmdir(file);
 const bad=s.update(d=>{d.items.failed=2;throw Error('reject');});
 const good=s.update(async d=>{d.items.next=3;assert.deepEqual((await s.load()).items,{old:1});});
 await assert.rejects(bad,/reject/);await good;
 assert.deepEqual(JSON.parse(await readFile(file)),{version:1,items:{old:1,next:3},extra:2});
 assert.equal((await stat(file)).mode&0o777,0o600);
 assert.deepEqual(await readdir(join(file,'..')),['items.json']);
});

test('손상된 파일을 덮지 않고 복구 뒤 다시 읽는다',async t=>{
 const file=await fixture(t);await writeFile(file,'{');
 const s=createJsonStore({file,initial:{items:{}}});
 await assert.rejects(s.update(()=>{}),SyntaxError);
 assert.equal(await readFile(file,'utf8'),'{');
 await writeFile(file,'{}');assert.deepEqual(await s.load(),{items:{}});
});

test('10건씩 20회 동시 저장 뒤 다시 읽어 200건 보존',async t=>{
 const file=await fixture(t),store=createJsonStore({file,initial:{items:{}}});
 for(let start=0;start<200;start+=10){
  await Promise.all(Array.from({length:10},(_,offset)=>store.update(data=>{data.items[start+offset]='kept';})));
 }
 const {items}=await createJsonStore({file,initial:{items:{}}}).load();
 assert.equal(Object.keys(items).length,200);
 assert.ok(Object.values(items).every(value=>value==='kept'));
});
