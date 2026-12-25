import test from 'node:test';
import assert from 'node:assert/strict';
import {createLiveRecent,orcaRow,villagerRow} from './session-recent.mjs';

function journal(text,partial=false,extra={}){
  return orcaRow({r:'assistant',sequence:12,sequence_index:0,p:JSON.stringify({
    observedAt:12,body:{blocks:[{type:'reasoning',text:'제외'},{type:'text',text},
      {type:'tool_result',text:'제외'},{type:'text',hidden:true,text:'제외'}]},partial,...extra})});
}
function villager(text,partial=false,extra={}){
  return villagerRow({kind:'message',seq:12,at:13,body:JSON.stringify({message:{
    role:'assistant',content:[{type:'thinking',text:'제외'},{type:'text',text},{type:'toolCall',text:'제외'}],
    ...(partial?{partial:true}:{stopReason:'stop'}),...extra}})},()=>[]);
}

for(const provider of ['orca','villager']){
  test(provider+' 공개 답 두 차례 갱신 후 완료, 대화 전환과 복귀',async()=>{
    let t=0,step=0;
    const texts=['확인','확인 중','확인 완료'];
    const source=provider==='orca'?journal:villager;
    const load=id=>[source(id==='aaaaaa'?texts[step]:'다른 대화',step!==2)];
    const read=createLiveRecent({readJournal:load,readVillager:load,now:()=>t});
    const a=provider+':aaaaaa',b=provider+':bbbbbb';
    const first=(await read(a)).messages[0];
    assert.equal(first.partial,true);
    assert.equal(first.text,texts[0]);
    t+=800;step++;
    const second=(await read(a)).messages[0];
    assert.deepEqual(second,{...first,text:texts[1]});
    const other=(await read(b)).messages[0];
    assert.equal(other.text,'다른 대화');
    assert.notEqual(other.id,first.id);
    assert.deepEqual((await read(a)).messages,[second]);
    t+=800;step++;
    assert.deepEqual((await read(a)).messages,[{...first,partial:false,text:texts[2]}]);
  });
}

test('숨은 내용, 도구, 비밀, 알 수 없는 메시지는 노출하지 않는다',async()=>{
  assert.equal(villager('제외',false,{stopReason:null}),null);
  assert.equal(villager('제외',true,{channel:'analysis'}),null);
  assert.equal(journal('제외',true,{hidden:true}),null);
  const entries=[
    {kind:'tool'},{role:'system'},{role:'tool'},{hidden:true},{root:false},{phase:'reasoning'},
    {text:'<think>제외'},{text:'password=example'},{text:'Authorization: test'},
    {text:'앞'.repeat(4010)+' token=example'},{text:'진행 중',partial:true,id:'public'},
  ].map(e=>({kind:'message',role:'assistant',text:'제외',...e}));
  const read=createLiveRecent({readJournal:()=>[],readTerminal:()=>({entries,orcaSessionId:'aaaaaa'})});
  const {messages}=await read('orca:aaaaaa');
  assert.deepEqual(messages.map(m=>m.text),['진행 중']);
  assert.equal(messages[0].partial,true);
  assert.deepEqual(await read('orca:bbbbbb'),{messages:[],error:'unavailable'});
});

test('공개 사용자 메시지와 첨부 형식 유지, 같은 답 갱신은 한 줄, 완료만 제공하면 진행을 추정하지 않음',async()=>{
  const user=villagerRow({seq:1,kind:'input',at:1,body:JSON.stringify({message:{role:'user',content:'질문'}})},()=>['/image']);
  const read=createLiveRecent({readVillager:()=>[user,villager('답',true),villager('답변')]});
  const {messages}=await read('villager:aaaaaa');
  assert.deepEqual(messages.map(m=>m.text),['질문','답변']);
  assert.deepEqual(messages[0].files,['/image']);
  assert.equal(messages[1].partial,false);
});

test('같은 요청은 합치고 제공자·대화별로 격리, 동시 읽기 및 초당 시작 수 제한',async()=>{
  let calls=0,t=0;
  const gate=Promise.withResolvers();
  const load=async()=>{calls++;await gate.promise;return [journal('완료')];};
  const read=createLiveRecent({readVillager:load,readJournal:load,now:()=>t});
  const a=read('orca:aaaaaa');
  assert.equal(read('orca:aaaaaa'),a);
  const b=read('villager:aaaaaa');
  const others=[read('orca:bbbbbb'),read('orca:cccccc')];
  assert.equal((await read('orca:dddddd')).error,'busy');
  gate.resolve();
  await Promise.all(others);
  assert.notEqual((await a).messages[0].id,(await b).messages[0].id);
  t=749;await read('orca:aaaaaa');assert.equal(calls,4);
  for(let i=0;i<8;i++)await read('orca:other'+i);
  assert.equal((await read('orca:another')).error,'busy');
  t=1000;await read('orca:aaaaaa');assert.equal(calls,13);
});

test('숨긴 기록은 터미널로 재조회하지 않으며 명시된 원본 번호 없이도 진행 중인 본문 교체를 따른다',async()=>{
  let t=0,calls=0;
  const read=createLiveRecent({
    now:()=>t,readJournal:id=>id==='hidden'?[null]:[],
    readTerminal:()=>{calls++;return {entries:[
      {kind:'message',role:'user',text:'질문'},
      {kind:'message',role:'assistant',text:t?'두 번째':'첫 번째',partial:!t},
    ]};},
  });
  assert.deepEqual(await read('orca:hidden'),{messages:[]});
  assert.equal(calls,0);
  const first=await read('orca:aaaaaa');t=1000;
  const next=await read('orca:aaaaaa');
  assert.equal(first.messages[1].id,next.messages[1].id);
  assert.equal(next.messages[1].text,'두 번째');
  assert.equal(next.messages[1].partial,false);
});

test('검증되지 않은 원격 조회는 거부하고, 최근 12개·본문 4000자·첨부 4개 한도를 지킨다',async()=>{
  const {evaluateAccess}=await import('./sigren-access.mjs');
  assert.equal(evaluateAccess({method:'GET',url:'/api/session/recent',headers:{host:'other.test'}},{boundPort:48370}).ok,false);
  const rows=Array.from({length:16},(_,i)=>({role:'user',id:i,text:'가'.repeat(4100),at:i,files:Array(6).fill('/image')}));
  const read=createLiveRecent({readVillager:()=>rows});
  const {messages}=await read('villager:aaaaaa');
  assert.equal(messages.length,12);
  assert.equal(messages[0].at,4);
  assert.equal(messages[0].text.length,4000);
  assert.equal(messages[0].files.length,4);
});
