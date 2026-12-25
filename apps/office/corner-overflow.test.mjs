import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const cssPath=path.join(path.dirname(fileURLToPath(import.meta.url)),'src','styles.css');

function ruleBody(css,selector){
  const idx=css.indexOf(`${selector}{`);
  assert.notEqual(idx,-1,`selector "${selector}" must exist in styles.css`);
  const end=css.indexOf('}',idx);
  assert.notEqual(end,-1,`selector "${selector}" must close`);
  return css.slice(idx+selector.length+1,end);
}

test('모바일 .corner 및 .working 상자는 화면 폭을 넘지 않고 긴 줄을 말줄임한다',()=>{
  const css=fs.readFileSync(cssPath,'utf8');
  const working=ruleBody(css,'.corner .working');
  assert.match(working,/(?:^|;)\s*max-width\s*:\s*100%\s*(?:;|$)/,'.corner .working에 max-width:100%가 있어야 함');

  const row=ruleBody(css,'.corner .w-row');
  assert.match(row,/(?:^|;)\s*min-width\s*:\s*0\s*(?:;|$)/,'.corner .w-row에 min-width:0이 있어야 함');

  const rowSpan=ruleBody(css,'.corner .w-row span');
  assert.match(rowSpan,/(?:^|;)\s*min-width\s*:\s*0\s*(?:;|$)/,'.corner .w-row span에 min-width:0이 있어야 함');
  assert.match(rowSpan,/(?:^|;)\s*overflow\s*:\s*hidden\s*(?:;|$)/);
  assert.match(rowSpan,/(?:^|;)\s*text-overflow\s*:\s*ellipsis\s*(?:;|$)/);
  assert.match(rowSpan,/(?:^|;)\s*white-space\s*:\s*nowrap\s*(?:;|$)/);

  const mobileCorner=ruleBody(css,'.mobile .corner');
  assert.match(mobileCorner,/(?:^|;)\s*max-width\s*:\s*calc\(100vw\s*-\s*20px\)\s*(?:;|$)/,'.mobile .corner에 max-width:calc(100vw - 20px)가 있어야 함');
});
