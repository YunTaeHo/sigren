import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {formatVillager,villagerHeading,legacyVillager} from './villager-message.mjs';
import {createConversationSender} from './villager-conversation-send.mjs';
import {createWatches} from './watches.mjs';
import {createOutbox} from './outbox.mjs';
import {presetMessage} from './team-context.mjs';

const from='villager:requester1',to='villager:worker0001';
const before=s=>s.split('\n—\n')[0];
async function sandbox(t){
  const dir=await mkdtemp(join(tmpdir(),'villager-layout-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  return name=>join(dir,name);
}

test('다섯 머리말, 실제 발신자, 기한·금지와 선택지, 빈 근거',()=>{
  const body='회의 전 건의 정리\n할 일: 새 건의를 묶어 주세요\n왜: 회의 준비\n기한: 오늘 네 시\n지킬 것: 삭제 금지';
  const request=formatVillager(body,{kind:'request',from});
  assert.match(request,/^\[요청\].*\n보낸 쪽: 확인 안 됨\n할 일: 새 건의를 묶어 주세요/);
  assert.match(request,/왜: 회의 준비\n기한: 오늘 네 시\n지킬 것: 삭제 금지/);
  assert.equal(formatVillager(request),request);
  const direct=formatVillager('[부탁 · villager:sample01에게서] 확인',{kind:'instruction',from:'human'});
  assert.match(direct,/^\[지시\] 확인\n보낸 쪽: 대표님/);
  assert.equal(formatVillager('회의 시간이 바뀌었어요',{kind:'notice'}),'[전달] 회의 시간이 바뀌었어요\n보낸 쪽: 시그렌\n내용: 회의 시간이 바뀌었어요\n할 일: 없음');
  const decision=formatVillager('정할 것: 몇 시인가요?\n선택지: 세 시 또는 네 시',{kind:'decision',from:'villager:unknown01'});
  assert.match(decision,/^\[결정 필요\].*\n보낸 쪽: 확인 안 됨\n정할 것: 몇 시인가요\?\n선택지: 세 시 또는 네 시/);
  assert.match(formatVillager('완료',{kind:'result',from}),/^\[결과\] 이전 요청에 대한 답변\n보낸 쪽: 확인 안 됨\n결론: 완료\n근거: 확인 안 됨\n남은 일: 확인 안 됨/);
});

test('긴 한 줄, 인용·경로·번호·명령은 원문에만, 비밀이 있으면 중단',()=>{
  const raw='[대표님 지시] 업무 번호 SIG-1 회의 준비 orca:abc123456 #77 /Users/test/a/b/c '+ '확인'.repeat(600)+
    '\n> 인용 첫 줄\n> 다음 줄\n자료 위치: /Users/test/긴 경로/기준.md\n먼저 node "/test/brief.mjs" villager:abc123456';
  const wire=formatVillager(raw,{kind:'request',from});
  assert.doesNotMatch(before(wire),/SIG-|77|abc123|orca:|villager:|Users|brief|대표님 지시/);
  assert.ok(before(wire).length<350);
  assert.equal(wire.split('\n—\n')[1],raw);
  assert.throws(()=>formatVillager('password='+'sample'.repeat(2)),/secret_detected/);
});

test('모의 부탁·우체통·받음·결과가 한 번만 연결되고 전송 전 원문과 중복 판정이 유지된다',async t=>{
  const path=await sandbox(t);
  let time=1000,report=null;
  const sent=[];
  const box=createOutbox({file:path('queue'),now:()=>time,deliver:async m=>{
    const raw=presetMessage(m.text,{key:m.key});
    const wire=formatVillager(raw,m.villager);
    assert.equal(wire.split('\n—\n')[1],raw);
    sent.push(wire);
    return {status:'saved'};
  }});
  const watch=createWatches({file:path('watch'),now:()=>time,
    send:async(key,text,dedupKey,villager)=>(await box.add({key,text,dedupKey,villager})).id,
    wake:async(key,text,villager)=>box.add({key,text,villager}),
    sendState:id=>box.list().find(x=>x.id===id)?.state,reportOf:()=>report});
  const task='[대표님 지시] 회의 전 건의 정리\n새로 온 건의 세 건을 확인해 주세요.';
  const ask=await watch.add({key:from,to,kind:'ask',text:task,file:'/sample/notes.md'});
  const original=box.list()[0].text;
  assert.ok((await box.add({key:to,text:original})).duplicate);
  await box.tick();
  assert.equal(box.list()[0].text,original);
  assert.equal(sent.length,1);
  assert.match(sent[0],/^\[요청\] 회의 전 건의 정리\n보낸 쪽: 확인 안 됨/);
  assert.ok(sent[0].includes('[부탁 '+ask.id.slice(0,8)+']'));
  const ack=JSON.parse(sent[0].match(/POST \/api\/agent\/watch (\{.*\})/)[1]);
  assert.equal(ack.id,ask.id);
  time++;
  const first=await watch.add(ack);time++;
  assert.equal((await watch.add(ack)).acked,first.acked);
  report={at:time,result:'다른 일'};await watch.tick();assert.equal(box.list().length,1);
  report={at:time,result:'[부탁 '+ask.id.slice(0,8)+'] 세 건을 묶었습니다',why:'회의 준비',ask:'먼저 볼 건의 선택'};
  await watch.tick();await watch.tick();await box.tick();
  assert.equal(sent.length,2);
  assert.equal(before(sent[1]),'[결과] 회의 전 건의 정리\n보낸 쪽: 확인 안 됨\n결론: 세 건을 묶었습니다\n근거: 회의 준비\n남은 일: 먼저 볼 건의 선택');
  assert.equal(villagerHeading(sent[1]),'부탁 결과 확인 · 회의 전 건의 정리');
  assert.equal(legacyVillager({text:original}).from,from);
});

test('모의 즉시 전송과 대기열은 실제 문구로 저장을 대조하며 재시도해도 머리말은 하나다',async()=>{
  for(const state of ['idle','working']){
    const wire=formatVillager('회의 전 확인',{kind:'instruction',from:'human'});
    const sent=[];
    let saved=false;
    const sender=createConversationSender({cli:'mock',target:'example',getState:async()=>state,
      latestSequence:()=>1,wait:async()=>{},wasSaved:(_id,_seq,text)=>saved&&text===wire,
      run:async(_cli,args)=>{sent.push(args);return {stdout:'{"status":"failed"}'};}});
    const msg={id:'a'.repeat(36),text:wire};
    assert.equal((await sender(msg)).status,'unconfirmed');
    assert.equal((await sender(msg)).status,'unconfirmed');
    saved=true;
    assert.equal((await sender(msg)).status,'saved');
    assert.equal(sent.length,2);
    for(const args of sent){
      assert.equal(args[1],state==='idle'?'resume':'queue');
      assert.equal(args.at(-1),wire);
    }
  }
});

test('우체통은 마을 밖 대화 항목에 마을 정보를 붙이지 않는다',async t=>{
  const path=await sandbox(t);
  const text='대화 상태 확인';
  const box=createOutbox({file:path('other')});
  const entry=await box.add({key:'orca:sample01',text,villager:{kind:'request'}});
  assert.equal(entry.text,text);assert.ok(!entry.villager);
});

test('한 줄의 명시된 항목을 나누고 장부 처리 명령을 위쪽에 보이지 않는다',()=>{
  const inline='새 건의 정리 왜: 내일 회의 기한: 오늘 네 시 지킬 것: 삭제 금지';
  assert.match(before(formatVillager(inline,{from})),/할 일: 새 건의 정리\n왜: 내일 회의\n기한: 오늘 네 시\n지킬 것: 삭제 금지/);
  const ledger='[대표님 건의 · 약속 1482abcd] 「글씨를 키워 주세요」\n건의 장부에서 promise edit {id:"1482abcd"} 로 적어 주세요.';
  const wire=formatVillager(ledger,{kind:'instruction',from:'human'});
  assert.doesNotMatch(before(wire),/promise|1482abcd|id:/);
  assert.equal(wire.split('\n—\n')[1],ledger);
});

test('문제와 요청을 나누고 결과에도 원래 요청 제목을 쓴다',()=>{
  const problem='시그렌에서 보낸 글이 길어서 용건을 찾기 어렵습니다.';
  const request='말머리와 줄바꿈을 적용해 주세요.';
  const body='[대표님 지시 · 시그렌 → AI 채팅창 메시지 읽기 쉽게]\n문제: '+problem+'\n요청: '+request;
  for(const original of [body,body.replaceAll('\n',' ').replaceAll(':','：')]){
    const wire=formatVillager(original,{kind:'request',from});
    assert.equal(before(wire),['[요청] '+request,'보낸 쪽: 확인 안 됨','할 일: '+request,'왜: '+problem].join('\n'));
    assert.equal(wire.split('\n—\n')[1],original);
    const result=formatVillager('적용했습니다.',{kind:'result',from,original});
    assert.equal(result.split('\n')[0],'[결과] '+request);
  }
});
