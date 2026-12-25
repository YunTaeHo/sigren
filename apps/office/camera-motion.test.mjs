import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3 as V} from 'three';
import {cameraMotion,cameraStep} from './src/camera-motion.js';

function rig(follow=false){
  const camera={position:new V(9,14,-22)};
  const orbit={target:new V(9,0,0),enableDamping:true,update(){}};
  const k={follow,pos:new V(),freeCam:true};
  const m=cameraMotion(camera);
  function frame(dt=1/60,mobile=false){
    k.freeCam=!m.restore(orbit,dt);
    m.follow(orbit,k,mobile,dt);
  }
  function open(target=new V(1,1,1)){
    m.focus(orbit,k,true);
    const pos=target.clone().add(new V(0,6,10));
    for(let i=0;i<180;i++)m.approach(orbit,pos,target,1/60);
  }
  return {m,camera,orbit,k,frame,open,close:()=>m.focus(orbit,k,false)};
}
for(const fps of [15,60,120]){
  test('수동 시점에서 대화 → 복귀 도중 회의 → 대화 → 복귀 '+fps,()=>{
    const {camera,orbit,k,open,close,frame}=rig();
    open();close();frame();
    open(new V(-15,0,24));open();close();
    for(let i=0;i<fps*4;i++)frame(1/fps);
    assert.equal(k.follow,false);
    assert.equal(k.freeCam,true);
    assert.deepEqual(orbit.target,new V(9,0,0));
    assert.deepEqual(camera.position,new V(9,14,-22));
  });
}
test('복귀 중 수동 조작은 이전 복귀보다 우선한다',()=>{
  const {camera,orbit,k,open,close,frame,m}=rig(true);
  open();close();frame();m.manual(k);
  const pos=camera.position.clone();
  for(let i=0;i<120;i++)frame();
  assert.deepEqual(camera.position,pos);
  assert.equal(k.follow,false);
  assert.equal(orbit.enableDamping,true);
});
test('반대편 회전과 탭 재개에서도 거리 유지, 한 프레임에 건너뛰지 않음',()=>{
  const {camera,orbit,m}=rig();
  const dest=new V(9,14,22);
  for(let i=0;i<180;i++){
    m.approach(orbit,dest,orbit.target,i===0?30:1/60);
    if(!i)assert.ok(camera.position.z<0);
    assert.ok(Math.abs(camera.position.distanceTo(orbit.target)-Math.hypot(14,22))<1e-6);
  }
  assert.deepEqual(camera.position,dest);
  assert.ok(cameraStep(30)<0.1);
});
test('이동은 같은 프레임에 반영하고 화면 폭 변경 시 중심만 부드럽게 이동',()=>{
  const {camera,orbit,k,frame,open,close}=rig(true);
  orbit.target.x=4;camera.position.x=4;
  open();close();
  for(let i=0;i<180;i++)frame();
  assert.equal(k.follow,true);
  k.pos.x+=1;frame();
  assert.equal(orbit.target.x,5);
  assert.equal(camera.position.x,5);
  frame(1/60,true);
  assert.ok(orbit.target.x>4&&orbit.target.x<5);
  for(let i=0;i<120;i++)frame(1/60,true);
  assert.equal(orbit.target.x,1);
  assert.equal(camera.position.x,1);
});
test('복귀 중 걷는 거리만큼 카메라와 복귀 지점이 함께 움직인다',()=>{
  const moving=rig(true),still=rig(true);
  for(const r of [moving,still]){
    r.camera.position.x=r.orbit.target.x=4;
    r.open();r.close();
  }
  for(let i=0;i<180;i++){
    if(i<60)moving.k.pos.x+=0.1;
    moving.frame();still.frame();
    assert.ok(Math.abs(moving.camera.position.x-still.camera.position.x-moving.k.pos.x)<1e-6);
    assert.ok(Math.abs(moving.orbit.target.x-still.orbit.target.x-moving.k.pos.x)<1e-6);
  }
  assert.ok(moving.k.freeCam);
});
test('자료 재표시나 화면 폭 변경으로 초기화가 다시 호출돼도 수동 구도를 유지한다',()=>{
  const {camera,orbit,k,m}=rig();
  m.initialize(orbit,k,false);
  assert.equal(camera.position.y,24);
  m.manual(k);
  camera.position.y=17;orbit.target.x=8;
  m.initialize(orbit,k,false);m.initialize(orbit,k,true);
  assert.equal(camera.position.y,17);
  assert.equal(orbit.target.x,8);
});

function zoomRig(){
  const state=rig(true);
  const {m,k,orbit,camera}=state;
  Object.assign(orbit,{minDistance:7,maxDistance:110});
  const distance=()=>camera.position.distanceTo(orbit.target);
  const wheel=(deltaY,ctrlKey=false,deltaMode=0)=>m.wheel(orbit,k,{deltaY,ctrlKey,deltaMode});
  const focusFrame=()=>{
    m.applyZoom(orbit);
    m.approach(orbit,new V(1,7,11),new V(1,1,1),1/60);
  };
  return {...state,distance,wheel,focusFrame};
}
test('트랙패드 연속 입력은 크기대로 합산하고 방향 변경과 거리 한계를 지킨다',()=>{
  const {wheel,m,orbit,distance}=zoomRig();
  const original=distance();
  for(let i=0;i<16;i++)wheel(-.5,true);
  m.applyZoom(orbit);
  assert.ok(distance()<original&&distance()>original*.9);
  const near=distance();
  wheel(3,false,1);m.applyZoom(orbit);
  assert.ok(distance()>near);
  for(const sign of [1,-1]){
    for(let i=0;i<50;i++){
      const before=distance();
      for(let j=0;j<20;j++)wheel(120*sign);
      m.applyZoom(orbit);
      assert.ok(Math.abs(distance()/before-1)<.13);
    }
    assert.ok(Math.abs(distance()-(sign===1?110:7))<1e-6);
  }
});
test('휠 입력 직후 같은 프레임에서 대화와 회의로 전환해도 원래 줌으로 복귀한다',()=>{
  const {wheel,m,orbit,k,distance,frame,focusFrame}=zoomRig();
  const original=distance();
  wheel(-100);
  m.focus(orbit,k,'talk');
  const saved=distance();
  assert.ok(saved<original);
  wheel(100);m.applyZoom(orbit);
  assert.equal(distance(),saved);
  {
    m.focus(orbit,k,'meeting');
    for(let i=0;i<140;i++)focusFrame();
    const before=distance();
    wheel(6,true);focusFrame();
    assert.ok(distance()>before*1.05);
    const after=distance();
    for(let i=0;i<12;i++)focusFrame();
    assert.ok(Math.abs(distance()-after)<1e-6);
    wheel(-120);
    for(let i=0;i<140;i++)focusFrame();
    assert.ok(distance()<before);
  }
  m.focus(orbit,k,false);
  for(let i=0;i<180;i++)frame();
  assert.ok(Math.abs(distance()-saved)<1e-6);
  assert.equal(k.follow,false);
});
test('자동 복귀 중 휠이 들어오면 직접 조작한 구도를 유지한다',()=>{
  const {m,orbit,k,distance,frame,wheel,focusFrame}=zoomRig();
  m.focus(orbit,k,'meeting');
  for(let i=0;i<120;i++)focusFrame();
  m.focus(orbit,k,false);frame();
  const previous=distance();
  wheel(-120);m.applyZoom(orbit);
  const manual=distance();
  assert.ok(manual<previous);
  for(let i=0;i<120;i++)frame();
  assert.equal(distance(),manual);
  assert.equal(k.follow,false);
});
for(const mobile of [true,false]){
  test('대화 중 휠·대상 변경·이동에도 구도 고정, 닫은 뒤 수동 줌 재개 '+(mobile?'폰':'컴퓨터'),()=>{
    const {m,camera,orbit,k,frame,wheel,distance}=zoomRig();
    wheel(-75);m.applyZoom(orbit);
    const pos=camera.position.clone(),target=orbit.target.clone(),radius=distance();
    for(let i=0;i<60;i++){
      m.focus(orbit,k,'talk');
      k.pos.x++;
      wheel(15,true);m.applyZoom(orbit);frame(1/15,mobile);
      assert.ok(pos.equals(camera.position)&&target.equals(orbit.target));
    }
    m.focus(orbit,k,false);frame(1/60,mobile);
    assert.ok(pos.equals(camera.position)&&target.equals(orbit.target));
    wheel(80);m.applyZoom(orbit);assert.ok(distance()>radius);
  });
}
test('회의 복귀 중 대화를 열면 정지하고 닫으면 원래 구도로 복귀',()=>{
  const {m,camera,orbit,k,frame,open,close}=rig();
  const original=camera.position.clone();
  open();close();frame();
  const pos=camera.position.clone();
  m.focus(orbit,k,'talk');
  for(let i=0;i<60;i++)frame();
  assert.ok(camera.position.equals(pos));
  close();for(let i=0;i<200;i++)frame();
  assert.ok(camera.position.equals(original));
});
