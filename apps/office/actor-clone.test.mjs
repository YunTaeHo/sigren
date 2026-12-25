import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {buildActor,disposeActor} from './src/actor-clone.js';

const watch=x=>{let n=0;x.addEventListener('dispose',()=>n++);return ()=>n;};
function character(){
  const scene=new THREE.Group(),root=new THREE.Bone(),hand=new THREE.Bone();hand.name='handslot.r';hand.position.y=1;hand.scale.setScalar(2);root.add(hand);scene.add(root);
  const geo=new THREE.BoxGeometry(1,2,1),n=geo.attributes.position.count;
  geo.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(new Uint16Array(n*4),4));
  geo.setAttribute('skinWeight',new THREE.Float32BufferAttribute(Float32Array.from({length:n*4},(_,i)=>i%4?0:1),4));
  const mat=new THREE.MeshStandardMaterial(),skeleton=new THREE.Skeleton([root,hand]);
  for(const name of ['Knight_Body','Knight_Head']){const m=new THREE.SkinnedMesh(geo,mat);m.name=name;scene.add(m);m.bind(skeleton);}
  return {scene,geo,mat,skeleton};
}
const skinned=c=>{const l=[];c.traverse(o=>{if(o.isSkinnedMesh)l.push(o);});return l;};

test('화면에서 빠진 캐릭터의 뼈대 그림과 바꾼 재질은 돌려주고, 원본은 그대로 둔다',()=>{
  const src=character();src.skeleton.computeBoneTexture();
  const kept=[src.geo,src.mat,src.skeleton.boneTexture].map(watch);
  for(let i=0;i<30;i++){
    const c=buildActor(src.scene,{color:'#f00',tint:'#0f0'}),meshes=skinned(c);
    const own=meshes.map(m=>{m.skeleton.computeBoneTexture();return watch(m.skeleton.boneTexture);}),mats=[...c.userData.owned].map(watch);
    assert.equal(mats.length,3);// 몸·머리 색 입힘 2, 몸 옷색 1
    disposeActor(c);
    assert.ok(own.every(n=>n()===1));assert.ok(meshes.every(m=>m.skeleton.boneTexture===null));assert.ok(mats.every(n=>n()===1));
  }
  assert.deepEqual(kept.map(n=>n()),[0,0,0]);
});
test('직접 만든 손도구는 돌려주고, 캐시에 있는 손도구 모델은 남긴다',()=>{
  const src=character(),geo=new THREE.BoxGeometry(),mat=new THREE.MeshBasicMaterial(),n=[watch(geo),watch(mat)];
  const made=buildActor(src.scene,{tool:h=>{assert.equal(h,2);return new THREE.Group().add(new THREE.Mesh(geo,mat));}});
  assert.equal(made.userData.hand.children.length,1);assert.equal(made.userData.hand.children[0].scale.x,.5);
  disposeActor(made);assert.deepEqual(n.map(f=>f()),[1,1]);
  const g2=new THREE.BoxGeometry(),m2=new THREE.MeshBasicMaterial(),k=[watch(g2),watch(m2)],toolScene=new THREE.Group().add(new THREE.Mesh(g2,m2));
  const c=buildActor(src.scene,{toolScene});assert.equal(c.userData.hand.children.length,1);
  disposeActor(c);assert.deepEqual(k.map(f=>f()),[0,0]);assert.equal(toolScene.scale.x,1);
});
