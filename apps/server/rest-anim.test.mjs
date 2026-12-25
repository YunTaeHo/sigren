import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {activityFor} from '../office/src/village-activity.js';
import {lookActivity} from '../office/src/activity-look.js';
import {restLook,REST_BASES,WAVE,waveDelay} from '../office/src/rest-anim.js';

const modelFile=name=>new URL(`../office/public/models/${name}.glb`,import.meta.url);
const names=f=>{const b=fs.readFileSync(modelFile(f));const j=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)).toString());return (j.animations||[]).map(a=>a.name);};
const EXTRA=['anim_tools','anim_simulation','anim_general'].flatMap(names);
const BODIES=['mage','barbarian','rogue','rogue_hooded','knight'];
const S=(key,extra)=>({key,name:'[개발][담당] '+key,status:'running',group:'running',...extra});

test('실제 판정 idle은 Sit_Floor_Idle 모양이어도 쉬는 동작이 사람마다 고르게 선택됨',()=>{
  const dev=S('villager:d',{status:'done',group:'recent'});
  const act=activityFor(dev);
  assert.equal(act.kind,'idle');
  const look=lookActivity(act);assert.equal(look.anim,'Sit_Floor_Idle');
  const seen=new Set();for(let i=0;i<40;i++){const r=restLook(look,'villager:k'+i);assert.ok(REST_BASES.includes(r.base));seen.add(r.base);if(r.wave)assert.notEqual(r.base,'Sit_Floor_Idle');}
  assert.deepEqual([...seen].sort(),['Idle','Idle_B','Sit_Floor_Idle']);
  assert.deepEqual(restLook(look,'villager:k1'),restLook(look,'villager:k1'),'같은 사람은 항상 같은 동작');
});
test('쉬는 중이 아닌 상태(업무·대기·멈춤·확인 안 됨·이상한 값·판정 없음)는 바꾸지 않음',()=>{
  for(const kind of ['work','reportWait','decisionWait','blocked','unknown','mystery'])
    assert.equal(restLook(lookActivity({kind,label:''}),'villager:x'),null,kind);
  assert.equal(restLook(null,'villager:x'),null);
});
test('쉬는 동작·손 흔들기 이름이 모든 캐릭터에서 실제로 재생 가능(모델 동작+동작 묶음)',()=>{
  for(const b of BODIES){const all=new Set([...names(b),...EXTRA]);for(const n of [...REST_BASES,WAVE])assert.ok(all.has(n),`${b}:${n}`);}
});
test('손 흔들기는 1회 재생 목록에 있음(무한 반복 방지)·간격은 18~34초',()=>{
  const kit=fs.readFileSync(new URL('../office/src/kit.jsx',import.meta.url),'utf8');
  const once=kit.match(/const ONCE=new Set\(\[([^\]]*)\]\)/)[1];assert.match(once,/'Waving'/);
  for(let n=0;n<20;n++){const d=waveDelay('villager:k',n);assert.ok(d>=18000&&d<34000);}
});
