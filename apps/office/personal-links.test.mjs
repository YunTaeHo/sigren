import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import test from 'node:test';

const folder=new URL('./src/',import.meta.url);
const sources=readdirSync(folder,{recursive:true})
  .filter(name=>/\.jsx?$/.test(name))
  .map(name=>[name,readFileSync(new URL(name,folder),'utf8')]);

test('개인용 화면에는 없는 회사 화면이나 저장소로 가는 링크와 버튼이 없다',()=>{
  assert.ok(sources.length>50);
  for(const [name,source] of sources){
    assert.doesNotMatch(source,/\/#decisions|github\.com|OFFICE_URL|href="\/"/,name);
  }
});

test('개인용 화면에는 주소가 빈 링크를 적어 두지 않는다',()=>{
  for(const [name,source] of sources){
    assert.doesNotMatch(source,/href=(?:""|\{(?:''|"")\})|startsWith\((?:''|"")\)|window\.open\((?:''|"")/,name);
  }
});
