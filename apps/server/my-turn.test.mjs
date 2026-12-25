import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {createClaudeLedger} from './claude-ledger.mjs';
import {createMyTurn} from './my-turn.mjs';
import {questionLines} from './my-turn-questions.mjs';
import {createReportMarks} from './report-marks.mjs';
import {createMyTurnRoutes} from './routes-my-turn.mjs';
import {buildResidentPrompt} from './resident-prompt.mjs';
import {createReports} from './team-context.mjs';
import {reportReply,withReport} from '../../shared/game-rules/report-reply.js';

const START=1798000000000;
const STAFF='11111111-1111-4111-8111-111111111111';
const DEV='22222222-2222-4222-8222-222222222222';
const DELIVERY='33333333-3333-4333-8333-333333333333';
const staffKey=`villager:${STAFF}`;
const devKey=`villager:${DEV}`;

async function village(work,{openClaude=async()=>({state:'ok',rows:[]})}={}){
  const folder=mkdtempSync(join(tmpdir(),'sigren-turn-'));
  let time=START;
  const now=()=>time;
  const ledger=createClaudeLedger({folder,now});
  const reports=createReports({file:join(folder,'reports.json'),now});
  const reportMarks=createReportMarks(join(folder,'marks.json'),{now,reports:()=>reports.view()});
  const messages=[];
  const delegations=[];
  ledger.add({id:STAFF,title:'[Staff][실장] 실장'});
  ledger.add({id:DEV,title:'[개발][팀장] 개발 팀장'});
  const read=createMyTurn({
    ledger,reports,reportMarks,readOpenClaude:openClaude,delegations:async()=>delegations,
    ownerStore:{load:async()=>({teamHeads:{staff:STAFF,dev:DEV}})},
    outbox:{list:key=>messages.filter(message=>!key||message.key===key)},
  });
  const later=(minutes=1)=>{time+=minutes*60000;return time;};
  const say=(id,text)=>{later();ledger.append(id,'input',{message:{role:'user',content:text}});};
  const answer=(id,text,stopReason='stop')=>{later();ledger.append(id,'message',{message:{role:'assistant',content:[{type:'text',text}],stopReason}});};
  const end=id=>{later();ledger.append(id,'turnEnd',{});};
  const report=async(key,result,ask='')=>{later();return reports.set({key,result,why:'까닭',ask});};
  try{
    await work({read,ledger,reports,reportMarks,messages,delegations,later,say,answer,end,report,now});
  }finally{
    ledger.close();
    rmSync(folder,{recursive:true,force:true});
  }
}
const titles=async read=>(await read()).questions.map(({title})=>title);
const confirm=(marks,row)=>marks.update({kind:'confirm',ids:row.ids.map(id=>'ask:'+id)});

test('뒤에 온 보고가 앞 물음을 가리지 않고, 여러 AI의 물음이 모두 남는다',()=>village(async({read,report})=>{
  await report(staffKey,'첫째 결과','이름을 가로 할까요?');
  await report(staffKey,'둘째 결과');
  await report(staffKey,'셋째 결과','색을 정해 주세요');
  await report(devKey,'개발 결과','버튼을 뺄까요?');
  const turn=await read();
  assert.deepEqual(turn.questions.map(({title,name})=>[title,name]),[
    ['버튼을 뺄까요?','개발 팀장'],['색을 정해 주세요','실장'],['이름을 가로 할까요?','실장'],
  ]);
  assert.deepEqual(turn.reports.map(({title})=>title),['둘째 결과']);
}));

test('보고가 서른 건 더 쌓이고 두 주가 지나도 답하지 않은 물음은 남는다',()=>village(async({read,report,later})=>{
  await report(staffKey,'첫 결과','어느 쪽으로 할까요?');
  await report(devKey,'개발 결과','이대로 둘까요?');
  for(let count=0;count<30;count++)await report(staffKey,`결과 ${count}`);
  later(14*1440);
  await report(staffKey,'오랜만의 결과');
  assert.deepEqual(await titles(read),['이대로 둘까요?','어느 쪽으로 할까요?']);
}));

test('보고를 읽기만 해서는 물음이 사라지지 않고, 닫거나 그 보고에 답해야 사라진다',()=>village(async({read,report,reportMarks,say,reports})=>{
  await report(staffKey,'첫째','가로 할까요?');
  const first=reports.view()[staffKey];
  await report(staffKey,'둘째','나로 할까요?');
  await reportMarks.update({ids:[`${staffKey}@${first.at}`],read:true});
  assert.equal((await titles(read)).length,2);
  say(STAFF,'다른 이야기입니다');
  assert.equal((await titles(read)).length,2);
  say(STAFF,withReport(reportReply(first),'가로 해 주세요'));
  assert.deepEqual(await titles(read),['나로 할까요?']);
  await confirm(reportMarks,(await read()).questions[0]);
  assert.deepEqual(await titles(read),[]);
}));

test('보고 없이 대화로만 물어도 뜨고, 주인이 그 뒤에 말하면 사라진다',()=>village(async({read,say,answer,end})=>{
  say(STAFF,'오늘 할 일을 정리해 줘');
  answer(STAFF,'세 가지만 여쭐게요.\n1. 급한 일은 무엇인가요?\n2. 회의가 있나요?');
  end(STAFF);
  assert.deepEqual(await titles(read),['급한 일은 무엇인가요?\n회의가 있나요?']);
  say(STAFF,'급한 일은 없어요');
  answer(STAFF,'정리했습니다. 궁금하면 말씀해 주세요.');
  end(STAFF);
  assert.deepEqual(await titles(read),[]);
}));

test('물은 뒤 팀장 결과가 들어와 다른 답을 해도 앞 물음은 남는다',()=>village(async({read,say,answer,end})=>{
  say(STAFF,'이름을 지어 줘');
  answer(STAFF,'가와 나 중 어느 쪽이 좋으세요?');
  end(STAFF);
  say(STAFF,'[팀장 결과 도착 · 개발 팀장]\n맡긴 일: 무엇\n결과: 끝');
  answer(STAFF,'개발 결과를 받았습니다.');
  end(STAFF);
  assert.deepEqual(await titles(read),['가와 나 중 어느 쪽이 좋으세요?']);
}));

test('도구를 쓰기 전에 한 물음도 놓치지 않고, 연결 실패 안내는 물음으로 세지 않는다',()=>village(async({read,say,answer,end})=>{
  say(STAFF,'찾아 줘');
  answer(STAFF,'영어 자료도 볼까요?','toolUse');
  answer(STAFF,'우선 한국어로 찾았습니다.');
  answer(STAFF,'설치됐는지 볼까요?','notice');
  end(STAFF);
  assert.deepEqual(await titles(read),['영어 자료도 볼까요?']);
}));

test('AI가 묻기 전에 써 둔 말이 뒤늦게 전해져도 물음을 지우지 않는다',()=>village(async({read,say,answer,end,messages,now})=>{
  say(STAFF,'첫째 일');
  messages.push({id:DELIVERY,key:staffKey,source:'human',state:'sent',text:'둘째 일',at:now(),documentKind:'direct'});
  answer(STAFF,'첫째 일은 어느 폴더인가요?');
  end(STAFF);
  say(STAFF,`둘째 일\n[시그렌 대화] 먼저 node "/a/brief.mjs" ${staffKey} --delivery ${DELIVERY}`);
  answer(STAFF,'둘째 일을 했습니다.');
  end(STAFF);
  assert.deepEqual(await titles(read),['첫째 일은 어느 폴더인가요?']);
}));

test('실장이 맡긴 일에서 팀장이 실장에게 물은 것은 주인 차례가 아니다',()=>village(async({read,say,answer,end,delegations})=>{
  delegations.push({sessionId:DEV,instruction:'화면을 살펴봐'});
  say(DEV,buildResidentPrompt({resident:{label:'개발 팀장',why:'개발'},owner:{},instruction:'화면을 살펴봐'}));
  answer(DEV,'어느 화면인가요?');
  end(DEV);
  assert.deepEqual(await titles(read),[]);
  say(DEV,'제가 직접 묻습니다');
  answer(DEV,'어느 화면을 볼까요?');
  end(DEV);
  assert.deepEqual(await titles(read),['어느 화면을 볼까요?']);
}));

test('첫인사는 물음으로 세지 않지만 첫 요청에 되물은 것은 센다',()=>village(async({read,say,answer,end})=>{
  const resident={label:'실장',why:'정리',isStaffHead:true};
  say(STAFF,buildResidentPrompt({resident,owner:{}}));
  answer(STAFF,'안녕하세요. 무엇을 도와드릴까요?');
  end(STAFF);
  say(DEV,buildResidentPrompt({resident:{label:'개발 팀장',why:'개발'},owner:{},instruction:'도와줘'}));
  answer(DEV,'어떤 언어인가요?');
  end(DEV);
  assert.deepEqual(await titles(read),['어떤 언어인가요?']);
}));

test('한 차례에 보고와 대화로 함께 물으면 한 줄로 묶고 한 번에 닫힌다',()=>village(async({read,say,answer,end,report,reportMarks})=>{
  say(STAFF,'정리해 줘');
  await report(staffKey,'정리했습니다','월요일로 할까요?');
  answer(STAFF,'월요일과 화요일 중 언제가 좋으세요?');
  end(STAFF);
  const {questions}=await read();
  assert.equal(questions.length,1);
  assert.equal(questions[0].title,'월요일로 할까요?');
  assert.equal(questions[0].also,'월요일과 화요일 중 언제가 좋으세요?');
  await confirm(reportMarks,questions[0]);
  assert.deepEqual(await titles(read),[]);
}));

test('멈춘 대화와 못 보낸 말이 까닭과 함께 뜨고, 닫은 뒤 또 멈추면 다시 뜬다',()=>village(async({read,ledger,messages,later,reportMarks,now})=>{
  ledger.setStatus(DEV,'failed','claude_limit');
  messages.push({id:'a',key:staffKey,source:'human',state:'failed',text:'이 말을 전해 줘',at:now()});
  messages.push({id:'b',key:staffKey,source:'work',state:'failed',text:'자동 안내',at:now()});
  const {stopped}=await read();
  assert.deepEqual(stopped.map(({kind,key})=>[kind,key]).sort(),[['stopped',devKey],['unsent',staffKey]]);
  assert.match(stopped.find(({kind})=>kind==='stopped').line,/사용 한도/);
  for(const row of stopped)await confirm(reportMarks,row);
  assert.deepEqual((await read()).stopped,[]);
  later();
  ledger.setStatus(DEV,'interrupted','app_closed');
  assert.equal((await read()).stopped.length,1);
  ledger.setStatus(DEV,'running');
  assert.equal((await read()).stopped.length,0);
}));

test('한 부분을 읽지 못하면 나머지는 보이고 그 부분은 확인 안 됨으로 알린다',()=>village(async({read,report})=>{
  await report(staffKey,'결과','할까요?');
  const turn=await read();
  assert.equal(turn.questions.length,1);
  assert.deepEqual(turn.unsure,['openClaude']);
  assert.equal(turn.openClaude.state,'unknown');
},{openClaude:async()=>{throw new Error('x');}}));

test('코드와 주소 속 물음표, 조건을 단 맺음말은 물음으로 세지 않는다',()=>{
  assert.deepEqual(questionLines('```js\na?b:c\n```\n`x?.y`를 고쳤어요.\nhttps://a.example/?q=1\n필요하면 말씀해 주세요.'),[]);
  for(const closing of ['궁금한 점이 있으시면 언제든 말씀해 주세요.','더 필요하시면 편하게 알려 주세요','원하시면 말씀해 주시면 됩니다.',
    '궁금한 점은 언제든 말씀해 주세요.','궁금한 점 있으시면 편히 물어봐 주세요.','필요하시면 요청해 주세요.','잠시만 기다려 주세요.','참고해 주세요.',
    '잘 부탁드립니다.','수정할 부분이 있으면 말씀해 주세요.','언제든 편하게 말씀해 주세요.']){
    assert.deepEqual(questionLines(closing),[],closing);
  }
  assert.deepEqual(questionLines('- **색**을 **골라** 주세요\n끝났습니다.'),['색을 골라 주세요']);
});

test('물음표 없이 부탁한 말은 「면」이 들어 있어도 놓치지 않는다',()=>{
  for(const asked of [
    '로그인 화면 문구를 정해 주세요.','화면 배치를 골라 주세요','진행하려면 둘 중 하나를 골라 주세요.',
    '둘 중 하나를 골라 주세요. 그러면 바로 시작하겠습니다.','폴더를 알려 주시면 바로 고치겠습니다.','초안을 확인해 주세요',
    '삭제를 승인해 주세요.','쓸 이름을 알려주십시오','배포가 필요하면 주소를 알려 주세요.','색을 골라 주세요. 궁금하면 말씀해 주세요.',
    '삭제해도 되는지 확인 부탁드립니다.','하나를 골라 주시기 바랍니다.','먼저 폴더를 정해 주셔야 합니다.',
    '위 표를 참고해 주시고 하나를 골라 주세요.','아래 표를 참고해 주세요, 그리고 색을 정해 주세요.','어느 시간이 좋은지 언제든 알려 주세요.',
    '시안을 참고해 주시면 좋겠고, 마감일을 알려 주세요.','색을 골라 주세요, 궁금한 점은 언제든 말씀해 주세요.',
    '바꾸고 싶은 게 있으면 알려 주세요, 없으면 승인해 주세요.','먼저 1번을 골라 주세요.필요하면 말씀해 주세요.',
    '배포할 주소가 있으면 알려 주세요.','색을 골라 주세요 (더 궁금하면 말씀해 주세요)',
  ])assert.deepEqual(questionLines(asked),[asked]);
});

test('한 차례에 두 번 물으면 이미 답한 앞 물음은 빠지고 뒤 물음만 남는다',()=>village(async({read,say,answer,end})=>{
  say(STAFF,'정리해 줘');
  answer(STAFF,'어느 폴더인가요?','toolUse');
  say(STAFF,'문서 폴더요');
  answer(STAFF,'언제까지 할까요?');
  end(STAFF);
  assert.deepEqual(await titles(read),['언제까지 할까요?']);
}));

test('주소는 주인 화면에서만 읽을 수 있고 쓰는 요청은 받지 않는다',async()=>{
  const handle=createMyTurnRoutes({json:(res,data,status=200)=>[status,data],readMyTurn:async()=>({ok:1})});
  const ask=(change={})=>handle({pathname:'/api/my-turn',office:true,...change,req:{method:'GET',headers:{'x-sigren-read':'my-turn'},...change.req}});
  assert.deepEqual(await ask(),[200,{ok:1}]);
  assert.equal((await ask({office:false}))[0],403);
  assert.equal((await ask({req:{headers:{}}}))[0],403);
  assert.equal((await ask({req:{method:'POST'}}))[0],405);
  assert.equal(await ask({pathname:'/api/other'}),false);
});
