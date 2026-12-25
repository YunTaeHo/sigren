import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';

const server=await createServer({
  root:fileURLToPath(new URL('.',import.meta.url)),configFile:false,
  server:{middlewareMode:true,hmr:false},appType:'custom',logLevel:'silent',
});
after(()=>server.close());
const {default:Onboarding}=await server.ssrLoadModule('/src/Onboarding.jsx');
const show=change=>renderToStaticMarkup(createElement(Onboarding,{
  ownerCall:'민지님',onTalk(){},onDecorate(){},
  flow:{state:{named:true,connected:false,finished:false,task:null},tools:null,step:'tools',open:true,busy:'',error:'',...change},
}));

test('사용량 안내는 실장 연결 버튼보다 앞에 나온다',()=>{
  const html=show({step:'staff',tools:{engine:'claude',state:'ready',choices:[{id:'claude',label:'Claude Code',state:'ready'}]}});
  assert.ok(html.indexOf('AI 사용량')>0);
  assert.ok(html.indexOf('AI 사용량')<html.indexOf('실장 연결하기'));
});

test('막힌 이유와 할 일을 보여 준다',()=>{
  const html=show({tools:{engine:'claude',state:'claude_not_installed',choices:[{id:'claude',label:'Claude Code',state:'claude_not_installed'}]}});
  assert.match(html,/Claude Code를 찾지 못했어요/);
  assert.match(html,/다시 확인/);
  assert.doesNotMatch(html,/쓸 AI 고르기/);
  assert.match(html,/도움 받을 글 복사/);
});

test('답이 오기 전에는 확인 버튼이 없고 답이 오면 답과 함께 나온다',()=>{
  const waiting=show({step:'task',state:{named:true,task:{answer:''}}});
  assert.doesNotMatch(waiting,/확인했어요/);
  const answered=show({step:'task',state:{named:true,task:{answer:'질문 세 가지예요'}}});
  assert.match(answered,/질문 세 가지예요/);
  assert.match(answered,/확인했어요/);
});

test('닫아 두면 이어 하기 버튼만 남고 끝나면 아무것도 보이지 않는다',()=>{
  assert.match(show({open:false}),/처음 안내 이어 하기/);
  assert.equal(show({open:false,state:{named:true,finished:true}}),'');
});

test('지금 단계와 끝난 단계를 글자로 알려 준다',()=>{
  const html=show({step:'staff',tools:{engine:'claude',state:'ready',choices:[{id:'claude',label:'Claude Code',state:'ready'}]}});
  assert.match(html,/4단계 중 3단계 · 지금 할 일: 실장 연결 · 끝난 단계 2개/);
  assert.match(html,/이름<small>완료/);
  assert.match(show({step:'done'}),/4단계 모두 끝났어요/);
});

test('답이 늦으면 안내를 끝낼 수 있고 도착을 모를 때만 다시 맡기기를 보여 준다',()=>{
  const task=change=>show({step:'task',state:{named:true,task:{answer:'',slow:true,arrived:true,...change}}});
  assert.match(task({}),/답은 나중에 보고 시작하기/);
  assert.doesNotMatch(task({}),/다시 맡기기/);
  assert.match(task({arrived:false}),/다시 맡기기/);
  assert.doesNotMatch(task({slow:false}),/시작하기/);
});

test('전해진 것을 확인하기 전에는 답을 쓰고 있다고 말하지 않고 실패 이유를 보여 준다',()=>{
  const task=change=>show({step:'task',state:{named:true,task:{answer:'',slow:false,arrived:false,...change}}});
  assert.doesNotMatch(task({}),/답을 쓰고 있어요/);
  assert.match(task({failure:'claude_not_logged_in'}),/로그인이 필요해요/);
  assert.match(task({arrived:true}),/답을 쓰고 있어요/);
});

test('실장을 연결하기 전에 할 수 없는 일과 사용량을 먼저 알린다',()=>{
  const tools={engine:'claude',state:'ready',choices:[{id:'claude',label:'Claude Code',state:'ready'}]};
  const html=show({step:'staff',tools});
  assert.match(html,/프로그램 실행과 로그인한 사이트 보기는 하지 못해요/);
  assert.ok(html.indexOf('본인 Claude Code 계정')<html.indexOf('실장 연결하기'));
  assert.match(show({tools:{...tools,state:'claude_not_logged_in'}}),/로그인이 필요해요/);
});

test('실장이 답하지 못하고 멈추면 까닭과 다시 맡기기를 보여 준다',()=>{
  const html=show({step:'task',state:{named:true,task:{answer:'',arrived:true,stopped:true,failure:'claude_limit'}}});
  assert.match(html,/사용 한도에 닿았어요/);
  assert.match(html,/다시 맡기기/);
});
