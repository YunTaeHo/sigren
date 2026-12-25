// 캐릭터 복제본 만들기와 돌려주기. 복제본만의 자원(뼈대, 색을 바꾼 재질, 직접 만든 손도구)은 화면에서 빠질 때 돌려준다.
// 원본(useGLTF 캐시)과 함께 쓰는 모양·재질·손도구 모델은 건드리지 않는다.
import * as THREE from 'three';
import {clone as skClone} from 'three/examples/jsm/utils/SkeletonUtils.js';

const CLOTHES=/(Body|Cape|Hat|Arm|Leg|Cloak|Helmet)/,FACE=/(Head|Eyes|Jaw)/,HAND=/^handslot\.?r$/i;
// tool(h): 새로 만든 손도구, toolScene: 캐시에 있는 손도구 모델
export function buildActor(scene,{height=1.7,hide=[],show=[],tint,color,tool,toolScene}={}){
  const c=skClone(scene),owned=new Set();
  const own=m=>{const x=m.clone();owned.add(x);return x;};
  let hand=null;
  c.traverse(o=>{
    if(!hand&&HAND.test(o.name))hand=o;
    if(!o.isMesh)return;
    o.castShadow=true;o.frustumCulled=false;
    if(hide.includes(o.name)&&!show.includes(o.name))o.visible=false;
    if(tint&&o.material){o.material=own(o.material);o.material.emissive=new THREE.Color(tint);o.material.emissiveIntensity=0.08;}
    if(color&&o.material&&CLOTHES.test(o.name)&&!FACE.test(o.name)){o.material=own(o.material);o.material.color=new THREE.Color(color);}
  });
  const b=new THREE.Box3().setFromObject(c),h=(b.max.y-b.min.y)||1;
  const it=toolScene?toolScene.clone(true):tool?.(h);
  if(it&&!toolScene)it.traverse(o=>{if(o.geometry)owned.add(o.geometry);for(const m of [o.material].flat())if(m)owned.add(m);});
  if(it&&hand){
    // 뼈의 크기 변환을 되돌려 도구가 원래 단위로 보이게
    const s=new THREE.Vector3();c.updateMatrixWorld(true);hand.getWorldScale(s);it.scale.divide(s);hand.add(it);
  }
  c.scale.setScalar(height/h);
  c.userData.hand=hand;c.userData.owned=owned;
  return c;
}
export function disposeActor(root){
  root.traverse(o=>{if(o.isSkinnedMesh)o.skeleton.dispose();});
  for(const x of root.userData.owned||[])x.dispose();
}
