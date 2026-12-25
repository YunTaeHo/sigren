import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const srcDir=path.join(path.dirname(fileURLToPath(import.meta.url)),'src');
const cssPath=path.join(srcDir,'top-bar.css');

function mediaBlocks(css,query){
  const blocks=[];
  let pos=0;
  while(true){
    const idx=css.indexOf(query,pos);
    if(idx===-1)break;
    const open=css.indexOf('{',idx);
    let depth=0;
    let end=-1;
    for(let i=open;i<css.length;i++){
      if(css[i]==='{')depth++;
      else if(css[i]==='}'){
        depth--;
        if(depth===0){end=i;break;}
      }
    }
    assert.notEqual(end,-1,`unclosed media query "${query}"`);
    blocks.push(css.slice(open+1,end));
    pos=end+1;
  }
  assert.ok(blocks.length>0,`media query "${query}" must exist in top-bar.css`);
  return blocks;
}

function ruleBody(block,selector){
  const escaped=selector.replace(/[.*+?^${}()|[\]\\]/g,'\\$&').replace(/\s+/g,'\\s+');
  const m=block.match(new RegExp(`(?:^|}|\\s)${escaped}\\s*\\{([^}]*)\\}`));
  assert.ok(m,`selector "${selector}" must exist`);
  return m[1];
}

test('1440px 데스크톱 상단 바(.hud2)는 styles.css보다 높은 특이도로 탭 최소 너비와 여백을 줄인다',()=>{
  const css=fs.readFileSync(cssPath,'utf8');
  const [desktop]=mediaBlocks(css,'@media(min-width:761px) and (max-width:1520px)');
  const tabs=ruleBody(desktop,'.app .hud2 .tabs3');
  assert.match(tabs,/(?:^|;)\s*margin-left\s*:\s*8px\s*(?:;|$)/);
  assert.match(tabs,/(?:^|;)\s*gap\s*:\s*4px\s*(?:;|$)/);

  const tab=ruleBody(desktop,'.app .hud2 .tabs3 .tab3');
  assert.match(tab,/(?:^|;)\s*min-width\s*:\s*0\s*(?:;|$)/);
});

test('390px 모바일 상단 바(.hud2 > .tray)는 단어 중간 줄바꿈 없이 감싸고 잘리지 않게 한다',()=>{
  const css=fs.readFileSync(cssPath,'utf8');
  const mobile=mediaBlocks(css,'@media(max-width:760px)').find(b=>b.includes('.app header.hud2'));
  assert.ok(mobile,'@media(max-width:760px) block for .app header.hud2 must exist');
  const tray=ruleBody(mobile,'.app .hud2>.tray');
  assert.match(tray,/(?:^|;)\s*flex-wrap\s*:\s*wrap\s*(?:;|$)/);
  assert.match(tray,/(?:^|;)\s*height\s*:\s*auto\s*(?:;|$)/);
  assert.match(tray,/(?:^|;)\s*min-height\s*:\s*34px\s*(?:;|$)/);
  assert.match(tray,/(?:^|;)\s*overflow-x\s*:\s*hidden\s*(?:;|$)/);
  assert.match(tray,/(?:^|;)\s*word-break\s*:\s*keep-all\s*(?:;|$)/);
  assert.match(tray,/(?:^|;)\s*overflow-wrap\s*:\s*normal\s*(?:;|$)/);
  assert.doesNotMatch(tray,/overflow-wrap\s*:\s*anywhere/);

  const badge=ruleBody(mobile,'.app .hud2>.tray b');
  assert.match(badge,/(?:^|;)\s*white-space\s*:\s*nowrap\s*(?:;|$)/);
});
