import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {STAFF} from './src/staff.js';
test('담당자는 공용 명단에서 읽고, 화면 코드에 번호를 적지 않는다',()=>{
  assert.equal(STAFF,'seat:staff-head');
  const dir=new URL('./src/',import.meta.url),bad=fs.readdirSync(dir).filter(f=>/\.jsx?$/.test(f)&&/(villager|orca):[A-Za-z0-9-]{12,}/.test(fs.readFileSync(new URL(f,dir),'utf8')));
  assert.deepEqual(bad,[]);
});
