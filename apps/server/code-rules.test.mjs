import test from 'node:test';
import assert from 'node:assert/strict';
import {checkRepository,findBrokenLinks,findDocProblems,findProblems,lowerLimits,measure} from '../../scripts/code-rules.mjs';
import {isSameCode} from '../../scripts/same-code.mjs';

test('저장소 전체가 코드 규칙과 문서 연결을 지킨다',()=>{
  assert.deepEqual(checkRepository().problems,[]);
});

test('새 파일에는 주석과 긴 줄을 허용하지 않는다',()=>{
  const text=`// 설명\nconst value='${'가'.repeat(200)}';\n`;
  assert.equal(findProblems('apps/server/new.mjs',text).length,2);
});

test('기존 파일은 허용치까지만 통과한다',()=>{
  const text='// 하나\n// 둘\n';
  assert.equal(findProblems('old.mjs',text,{comments:2,longLines:0}).length,0);
  assert.equal(findProblems('old.mjs',text,{comments:1,longLines:0}).length,1);
});

test('주소 속 빗금은 주석으로 세지 않는다',()=>{
  assert.equal(measure("const url='https://example.com/a';\n").comments,0);
  assert.equal(measure('const a=1; // 이유\n').comments,1);
  assert.equal(measure('  {/* 화면 */}\n').comments,1);
});

test('허용치는 내려가기만 하고 사라진 파일은 빠진다',()=>{
  const limits={'a.mjs':{comments:3,longLines:1},'b.mjs':{comments:1,longLines:0},'gone.mjs':{comments:5,longLines:5}};
  const files=[['a.mjs','// 하나\n'],['b.mjs','// 하나\n// 둘\n']];
  assert.deepEqual(lowerLimits(limits,files),{'a.mjs':{comments:1,longLines:0},'b.mjs':{comments:1,longLines:0}});
});

test('없는 문서로 가는 연결을 찾는다',()=>{
  const problems=findBrokenLinks('README.md','[있음](docs/a.md) [없음](docs/b.md)',path=>path==='docs/a.md');
  assert.deepEqual(problems,['README.md: 없는 문서 docs/b.md']);
});

test('주석, 줄바꿈, 안쪽 이름만 바꾸면 같은 코드로 보고 동작이 바뀌면 다르게 본다',()=>{
  const before='// 이유\nexport const add=(a,b)=>{const c=a+b;return c;};';
  const tidy='export const add=(a,b)=>{\n  const sum=a+b;\n  return sum;\n};\n';
  assert.equal(isSameCode('a.mjs',before,tidy),true);
  assert.equal(isSameCode('a.mjs',before,tidy.replace('a+b','a-b')),false);
  assert.equal(isSameCode('a.mjs',before,tidy.replace('add','plus')),false);
});

const featureLink='[보고](docs/보고.md)';
const guideTable='| 증상 | 문서 |\n|---|---|\n';
function documentProblems({core='',guide=guideTable+'| 보고가 안 보임 | '+featureLink+' |',readme='',extra=[]}={}){
  const files={'AGENTS.md':guide,'README.md':readme,'docs/architecture.md':core,'docs/보고.md':''};
  return findDocProblems([...Object.keys(files),...extra],path=>files[path],path=>Object.hasOwn(files,path));
}

test('핵심 지도는 마지막 줄바꿈 유무와 관계없이 119줄과 120줄까지 통과하고 121줄은 막는다',()=>{
  for(const end of ['','\n','\r\n']){
    for(const count of [119,120,121]){
      const core=Array(count).fill('안내').join('\n')+end;
      const expected=count===121?['docs/architecture.md: 121줄, 허용 120줄']:[];
      assert.deepEqual(documentProblems({core}),expected);
    }
  }
});

test('기능 문서가 안내표에 없으면 README나 표 밖에 링크가 있어도 누락이다',()=>{
  const missing=['AGENTS.md: 표에 빠진 문서 docs/보고.md'];
  assert.deepEqual(documentProblems({guide:''}),missing);
  assert.deepEqual(documentProblems({guide:'~~~\n'+guideTable+'| 보고 | '+featureLink+' |\n~~~'}),missing);
  assert.deepEqual(documentProblems({guide:'',readme:guideTable+'| 보고 | '+featureLink+' |'}),missing);
  assert.deepEqual(documentProblems({guide:guideTable+'\n'+featureLink}),missing);
  assert.deepEqual(documentProblems({guide:guideTable+'| 보고 | '+featureLink+' |'}),[]);
});

test('안내표의 여러 링크와 기존 문서·파일·서버 경로 검사를 함께 적용한다',()=>{
  const guide=guideTable+'| 보고 | '+featureLink+' · [기타](docs/기타.md) |';
  const core='`없는파일.js`';
  const extra=['apps/server/routes-sample.mjs','apps/server/services-sample.mjs'];
  assert.deepEqual(documentProblems({guide,core,extra,readme:'[옛 문서](옛문서.md)'}),[
    'README.md: 없는 문서 옛문서.md',
    'AGENTS.md: 없는 문서 docs/기타.md',
    'docs/architecture.md: 없는 파일 없는파일.js',
    'docs/architecture.md: 빠진 파일 routes-sample.mjs',
    'docs/architecture.md: 빠진 파일 services-sample.mjs',
  ]);
});
