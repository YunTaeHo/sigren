import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';

const simulateBrief=`
 import files from 'node:fs/promises';
 import {syncBuiltinESMExports} from 'node:module';
 import {randomUUID} from 'node:crypto';
 const [recipient,kind]=process.argv.slice(1);
 const id=randomUUID();
 const delivery=kind?{kind,id}:undefined;
 const readFile=files.readFile;
 files.readFile=async(path,...options)=>String(path).endsWith("agent-token")?randomUUID():readFile(path,...options);
 syncBuiltinESMExports();
 globalThis.fetch=async()=>Response.json({rulesVer:'r2',delivery});
 process.argv=[process.execPath,'brief.mjs',recipient];
 if(kind)process.argv.push('--delivery',id);
 await import('./brief.mjs');
`;

function brief(recipient,kind=''){
 const args=['--input-type=module','--eval',simulateBrief,recipient,kind];
 return execFileSync(process.execPath,args,{cwd:import.meta.dirname,encoding:'utf8'});
}

test('사용자의 AI에게 시그렌 코드를 고치는 문서 안내를 보내지 않는다',()=>{
 for(const recipient of ['villager:otherteam','orca:otherteam']){
  for(const kind of ['','direct','request','result','notice']){
   assert.equal(brief(recipient,kind).includes('AGENTS.md'),false);
  }
 }
});

test('답이 필요한 전달에만 보고 방법을 붙인다',()=>{
 const asksForReport=kind=>brief('villager:otherteam',kind).includes('/api/agent/report');
 assert.equal(asksForReport('request'),true);
 assert.equal(asksForReport('direct'),true);
 assert.equal(asksForReport('result'),false);
 assert.equal(asksForReport('notice'),false);
});
