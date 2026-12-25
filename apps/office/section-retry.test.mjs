import {after,before,test} from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';

let server;
let boundary;
let onboarding;
let text;

before(async()=>{
  server=await createServer({
    root:fileURLToPath(new URL('.',import.meta.url)),
    configFile:false,
    server:{middlewareMode:true,hmr:false,watch:null},
    optimizeDeps:{noDiscovery:true},
  });
  boundary=await server.ssrLoadModule('/src/SectionBoundary.jsx');
  onboarding=await server.ssrLoadModule('/src/Onboarding.jsx');
  text=await server.ssrLoadModule('/src/onboarding-text.js');
});
after(()=>server?.close());

function failedSection(props){
  const section=new boundary.default(props);
  section.setState=change=>Object.assign(section.state,change);
  section.fail=error=>{
    Object.assign(section.state,boundary.default.getDerivedStateFromError());
    section.componentDidCatch(error);
  };
  return section;
}

test('모델 오류는 정한 횟수만 다시 시도하고 그 뒤에는 오류로 남는다',context=>{
  context.mock.timers.enable({apis:['setTimeout']});
  let released=0;
  const section=failedSection({canRetry:()=>true,beforeRetry:()=>{released+=1;}});
  for(const delay of boundary.RETRY_DELAYS){
    section.fail(new Error('끊김'));
    assert.deepEqual(section.state,{failed:true,retrying:true});
    context.mock.timers.tick(delay);
    assert.deepEqual(section.state,{failed:false,retrying:false});
  }
  section.fail(new Error('끊김'));
  assert.deepEqual(section.state,{failed:true,retrying:false});
  assert.equal(released,boundary.RETRY_DELAYS.length);
});

test('코드 오류는 다시 시도하지 않는다',()=>{
  const section=failedSection({canRetry:()=>false});
  section.fail(new Error('코드 오류'));
  assert.deepEqual(section.state,{failed:true,retrying:false});
});

test('첫 답은 굵게 기호 대신 굵은 글자로 끝까지 보인다',()=>{
  const answer=`1. **할 일 정리**: 순서 잡기\n\n${'가'.repeat(700)}\n\n**마지막**`;
  const flow={visible:true,state:{step:'task',task:{id:'plan',answer,arrived:true}},pause(){},confirmTask(){}};
  const html=renderToStaticMarkup(createElement(onboarding.TaskAnswer,{flow,onTalk(){}}));
  assert.ok(html.includes('<b>할 일 정리</b>'));
  assert.ok(html.includes('<b>마지막</b>'));
  assert.ok(!html.includes('**'));
});

