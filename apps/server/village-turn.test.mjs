import test from 'node:test';
import assert from 'node:assert/strict';
import {turnToward} from '../office/src/turn.js';

const rad = degrees => degrees * Math.PI / 180;
const near = (angle, expected) => assert.ok(Math.abs(angle - expected) < 1e-9, `${angle} != ${expected}`);
const heading = (x,z,yaw) => Math.atan2(x*Math.cos(yaw)+z*Math.sin(yaw), -x*Math.sin(yaw)+z*Math.cos(yaw));

test('위에서 왼쪽과 왼쪽에서 위로 돌 때 카메라 각도와 관계없이 90도만 돈다',()=>{
  for(let angle=-180; angle<=180; angle+=5){
    const up=heading(0,-1,rad(angle)),left=heading(-1,0,rad(angle));
    near(turnToward(up,left,0.5)-up,rad(45));
    near(turnToward(left,up,0.5)-left,rad(-45));
    near(turnToward(up,left,1)-up,rad(90));
  }
});

test('경계의 두 표현과 작은 방향 변화, 멈춤, 정반대 방향을 처리한다',()=>{
  near(turnToward(Math.PI,-Math.PI,0.5),Math.PI);
  near(turnToward(rad(179),rad(-179),0.5),Math.PI);
  near(turnToward(rad(-179),rad(179),0.5),-Math.PI);
  near(turnToward(1,2,0),1);
  near(turnToward(0,Math.PI,0.5),Math.PI/2);
  near(turnToward(0,-Math.PI,0.5),-Math.PI/2);
});

test('파티장과 마을 인물이 여러 바퀴 돌아도 프레임마다 같은 쪽으로 수렴한다',()=>{
  for(const rate of [8,10]){
    let angle=Math.PI;
    for(let i=0;i<5;i++)for(const target of [-Math.PI/2,0,Math.PI/2,Math.PI]){
      const start=angle;
      for(let frame=0;frame<240;frame++){
        const next=turnToward(angle,target,rate/60);
        assert.ok(next>=angle&&next-angle<=rad(16));
        angle=next;
      }
      near(angle-start,Math.PI/2);
    }
  }
});
