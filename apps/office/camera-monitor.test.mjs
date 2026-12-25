import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera,Vector3} from 'three';
import {cameraMonitor} from './src/camera-monitor.js';
import {cameraMotion} from './src/camera-motion.js';

test('카메라 변화만 기록하고 반복 신호와 입력 직후 줌은 제외한다',()=>{
  let t=1000;
  const out=[],m=cameraMonitor(x=>out.push(x),()=>t);
  const c=new PerspectiveCamera(),target=new Vector3();
  const frame=(dt=.016)=>m.sample(c,target,dt,'follow');
  c.position.z=24;frame();target.x=5;frame();assert.equal(out.length,0);
  c.position.z=10;frame();c.position.z=24;frame();
  assert.equal(out.length,1);
  assert.deepEqual(Object.keys(out[0]),['kind','mode','ms','move','zoom','turn']);
  t+=11000;m.manual();c.position.z=12;frame();
  assert.equal(out.length,1);
  t+=2000;c.rotation.y=1;frame();frame(.3);frame(5);
  c.position.y=NaN;frame();
  assert.deepEqual(out.map(x=>x.kind),['jump','jump','slow','pause','invalid']);
});
test('대화와 복귀의 정상 보간은 튐으로 기록하지 않는다',()=>{
  const c=new PerspectiveCamera(),orbit={target:new Vector3(),update(){c.lookAt(this.target);}};
  const k={pos:new Vector3(),follow:true};
  const motion=cameraMotion(c),events=[],m=cameraMonitor(x=>events.push(x));
  motion.initialize(orbit,k,false);m.sample(c,orbit.target,.016,'follow');
  motion.focus(orbit,k,true);
  for(let i=0;i<120;i++){
    motion.approach(orbit,new Vector3(4,7,11),new Vector3(1,1,1),.016);
    m.sample(c,orbit.target,.016,'talk');
  }
  motion.focus(orbit,k,false);
  for(let i=0;i<140;i++){
    motion.restore(orbit,.016);m.sample(c,orbit.target,.016,'return');
  }
  assert.deepEqual(events,[]);
});

test('느린 폰에서 대화 후 멀리 복귀해도 한 장면의 줌 변화는 18% 이내',()=>{
  const c=new PerspectiveCamera(),orbit={target:new Vector3(),update(){c.lookAt(this.target);}};
  const k={pos:new Vector3(),follow:true};
  const motion=cameraMotion(c),events=[],m=cameraMonitor(x=>events.push(x));
  motion.initialize(orbit,k,true);
  const initial=c.position.clone();
  motion.focus(orbit,k,true);
  for(let i=0;i<120;i++)motion.approach(orbit,new Vector3(2,7.5,10.5),new Vector3(1,1.1,1),1/60);
  m.sample(c,orbit.target,.016,'talk');
  motion.focus(orbit,k,false);
  for(let i=0;i<80;i++){
    const before=c.position.distanceTo(orbit.target);
    motion.restore(orbit,.066);
    assert.ok(Math.abs(c.position.distanceTo(orbit.target)/before-1)<.180001);
    m.sample(c,orbit.target,.066,'return');
  }
  assert.deepEqual(c.position,initial);
  assert.deepEqual(events,[]);
});
