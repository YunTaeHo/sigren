import {after,before,test} from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';

let server;
let render;

before(async()=>{
  server=await createServer({
    root:fileURLToPath(new URL('.',import.meta.url)),
    configFile:false,
    server:{middlewareMode:true,hmr:false,watch:null},
    optimizeDeps:{noDiscovery:true}
  });
  const {ChatText}=await server.ssrLoadModule('/src/ChatText.jsx');
  render=props=>renderToStaticMarkup(createElement(ChatText,props));
});
after(()=>server?.close());

test('직접 대화, 출처 미확인, 실시간 답변에 같은 제목·강조·목록·표·코드 적용',()=>{
  const text='## **제목**\n- 항목\n|항목|수|\n|---|---|\n|예시|1|\n> 인용\n`코드`';
  const expected=render({text,fold:true});
  for(const pattern of ['md-h2','<b>제목</b>','md-li','<th>항목</th>','md-quote','<code>코드</code>'])assert.ok(expected.includes(pattern));
  assert.equal(render({text}),expected);
  assert.equal(render({text,partial:true,summary:true}),expected);
  assert.equal(render({text:'**질문**',inline:true}),'<b>질문</b>');
});

test('대화 글은 이미지와 파일을 읽지 않고 태그를 글로 남긴다',()=>{
  const text='![그림](/api/session/image?path=mock)\n<img src="test">\n![외부](https://example.invalid/img)';
  const safe=render({text});
  assert.doesNotMatch(safe,/<img |<a |session\/image|example\.invalid/);
  assert.match(safe,/이미지 · 그림/);
  assert.match(safe,/&lt;img/);
});

test('진행 답은 접지 않고 완료된 긴 글만 접으며 요약은 정본으로 연결한다',()=>{
  const text='**시작**\n\n'+'글'.repeat(950)+'끝';
  const summary=render({text,summary:true,openFull:()=>{}});
  assert.match(summary,/정본에서 전체 보기/);
  assert.doesNotMatch(summary,/끝/);
  assert.match(render({text,fold:true}),/더 보기/);
  const partial=render({text,fold:true,partial:true,summary:true});
  assert.match(partial,/끝/);
  assert.doesNotMatch(partial,/더 보기/);
});
