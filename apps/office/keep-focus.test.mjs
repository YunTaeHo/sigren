import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {nextFocus,windowInFront} from './src/keep-focus.js';

test('Tab은 안내 창 안에서만 돌고 창 밖에 있으면 안으로 들어온다',()=>{
  const items=['확인했어요','도움 받을 글 복사','나중에 하기'];
  assert.equal(nextFocus(items,'나중에 하기',false),'확인했어요');
  assert.equal(nextFocus(items,'확인했어요',true),'나중에 하기');
  assert.equal(nextFocus(items,'확인했어요',false),'도움 받을 글 복사');
  assert.equal(nextFocus(items,'오늘',false),'확인했어요');
  assert.equal(nextFocus([],'오늘',false),null);
});

function brightness(color){
  const [red,green,blue]=color.match(/[0-9a-f]{2}/gi).map(part=>{
    const value=Number.parseInt(part,16)/255;
    return value<=0.04045?value/12.92:((value+0.055)/1.055)**2.4;
  });
  return red*0.2126+green*0.7152+blue*0.0722;
}

test('안내 창의 주의 글자는 바탕과 4.5배 넘게 차이 난다',()=>{
  const styles=readFileSync(new URL('./src/onboarding.css',import.meta.url),'utf8');
  const text=/\.onb \.warn\{color:(#[0-9a-f]{6})\}/.exec(styles)[1];
  assert.ok((brightness('#f7efdd')+0.05)/(brightness(text)+0.05)>4.5);
});

test('스크롤되는 첫 답 상자에도 Tab이 멈춰 키보드로 넘길 수 있다',()=>{
  const screen=readFileSync(new URL('./src/Onboarding.jsx',import.meta.url),'utf8');
  const focusable=readFileSync(new URL('./src/keep-focus.js',import.meta.url),'utf8');
  assert.match(screen,/className="onb-answer" tabIndex=\{0\}/);
  assert.match(focusable,/\[tabindex="0"\]/);
});

test('앞에 창이 열려 있으면 이동 키가 뒤의 마을을 움직이지 않는다',()=>{
  const pageWith=found=>({querySelector:()=>found});
  assert.equal(windowInFront(pageWith({})),true);
  assert.equal(windowInFront(pageWith(null)),false);
  const world=readFileSync(new URL('./src/World.jsx',import.meta.url),'utf8');
  assert.match(world,/if\(typing\(e\)\|\|windowInFront\(\)/);
  assert.match(world,/tagName\|\|''\)\|\|windowInFront\(\)\)return;/);
});
