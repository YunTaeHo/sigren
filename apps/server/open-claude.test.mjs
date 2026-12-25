import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,realpathSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {createOpenClaude,readAgentRows} from './open-claude.mjs';

const home='/home/minji';
const row=(change={})=>({pid:1,cwd:`${home}/code/shop`,kind:'interactive',startedAt:1,sessionId:'talk-1',name:'결제 고치기',status:'idle',...change});
const found=()=>({path:'/bin/claude',exists:true});
const reader=(outcome,options={})=>createOpenClaude({
  run:async(...args)=>{options.calls?.push(args);if(outcome instanceof Error)throw outcome;return {stdout:outcome,stderr:''};},
  resolveClaude:found,env:{PATH:'/bin',CLAUDECODE:'1'},home,...options,
});

test('허락 창과 질문 창을 가려 답 기다림으로 보인다',()=>{
  const rows=readAgentRows(JSON.stringify([
    row({status:'waiting',waitingFor:'permission prompt'}),row({status:'waiting',waitingFor:'input needed'}),
    row({status:'waiting',waitingFor:'dialog open'}),row({status:'busy'}),row(),
  ]),{home});
  assert.deepEqual(rows.map(({status,wants})=>[status,wants]),[
    ['waiting','permission'],['waiting','question'],['waiting','answer'],['busy',undefined],['idle',undefined],
  ]);
  assert.deepEqual(rows[0],{id:'talk-1',name:'결제 고치기',folder:'shop',path:'~/code/shop',status:'waiting',wants:'permission'});
});

test('뒤에서 도는 대화가 막히면 답 기다림이고, 모르는 상태는 쉬는 중으로 바꾸지 않는다',()=>{
  const rows=readAgentRows(JSON.stringify([
    row({kind:'background',status:undefined,state:'blocked'}),row({status:'busy',state:'blocked'}),
    row({status:undefined,state:'working'}),row({status:'새 상태'}),row({status:undefined}),
  ]),{home});
  assert.deepEqual(rows.map(({status})=>status),['waiting','waiting','busy','unknown','unknown']);
});

test('명령이 없거나, 실패하거나, 모르는 글이 나오면 0개가 아니라 확인 안 됨이다',async()=>{
  const missing=createOpenClaude({run:async()=>assert.fail('부르면 안 된다'),resolveClaude:()=>({path:'',exists:false}),home});
  assert.deepEqual(await missing(),{state:'unknown',why:'claude_not_installed',rows:[]});
  for(const outcome of [new Error('unknown option --json'),'','에이전트 3개','{"agents":[]}','[null]','[{"status":"idle"}]']){
    assert.deepEqual(await reader(outcome)(),{state:'unknown',why:'unreadable',rows:[]},String(outcome));
  }
  assert.deepEqual(await reader('[]')(),{state:'ok',rows:[]});
});

test('시그렌이 켠 대화는 번호와 작업 폴더 두 가지로 거른다',async()=>{
  const folder=realpathSync(mkdtempSync(join(tmpdir(),'sigren-open-')));
  try{
    const work=join(folder,'work');
    mkdirSync(join(work,'안쪽'),{recursive:true});
    const rows=[row(),row({sessionId:'own'}),row({sessionId:'b',cwd:work}),row({sessionId:'c',cwd:join(work,'안쪽')}),row({sessionId:'d',cwd:work+'-other'})];
    const {rows:shown}=await reader(JSON.stringify(rows),{ownSessionIds:()=>['own'],ownFolder:work})();
    assert.deepEqual(shown.map(({id})=>id),['talk-1','d']);
  }finally{rmSync(folder,{recursive:true,force:true});}
});

test('정해진 명령 하나만 부르고, 잠깐 사이의 물음은 한 번 읽은 것을 함께 쓴다',async()=>{
  const calls=[];
  let time=0;
  const read=reader('[]',{calls,now:()=>time});
  await Promise.all([read(),read()]);
  await read();
  assert.equal(calls.length,1);
  const [path,args,options]=calls[0];
  assert.deepEqual([path,args],['/bin/claude',['agents','--json']]);
  assert.equal(options.env.CLAUDECODE,undefined);
  assert.ok(options.timeout>0);
  time=5000;
  await read();
  assert.equal(calls.length,2);
});
