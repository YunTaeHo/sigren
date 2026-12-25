import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import test from 'node:test';

const screenFolder=new URL('./src/',import.meta.url);
const serverFolder=new URL('../server/',import.meta.url);
const read=(folder,pattern)=>readdirSync(folder).filter(name=>pattern.test(name)&&!name.endsWith('.test.mjs'))
  .map(name=>[name,readFileSync(new URL(name,folder),'utf8')]);
const screens=read(screenFolder,/\.jsx?$/);
const servers=read(serverFolder,/\.mjs$/);

test('화면이 부르는 주소는 모두 서버에 있다',()=>{
  const served=servers.map(([,source])=>source).join('\n');
  const called=screens.flatMap(([name,source])=>[...source.matchAll(/['"`](\/api\/[a-z/-]+)/g)].map(match=>[name,match[1]]));
  assert.ok(called.length>10);
  for(const [name,address] of called)assert.ok(served.includes(address),`${name}: ${address}`);
});

test('뺀 기능의 이름이 늘 보이는 안내 글에 남지 않는다',()=>{
  const app=readFileSync(new URL('App.jsx',screenFolder),'utf8');
  const help=[...app.matchAll(/^const HELP_(?:MAP|LIST)='(.*)';$/gm)].map(match=>match[1]).join('\n');
  assert.match(help,/Q = 내 차례/);
  assert.doesNotMatch(help,/오늘|기록|문서판|건의|약속/);
});

test('주인이 고르지 않은 다른 AI 앱이나 GitHub 명령을 부르는 코드가 없다',()=>{
  for(const [name,source] of servers){
    assert.doesNotMatch(source,/SIGREN_CODEX|codexCli|orcaCli|tools\.orca|GH_BIN|run(?:Cmd)?\(\s*['"](?:codex|orca|gh)['"]/,name);
  }
});
