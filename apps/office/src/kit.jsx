// KayKit(CC0) 모델 공용 부품: 소품(Prop) · 애니메이션 캐릭터(Actor) · 육각 땅(HexGround)
import {useEffect,useLayoutEffect,useMemo,useRef} from 'react';
import {useAnimations} from '@react-three/drei';
import {useFrame} from '@react-three/fiber';
import {buildActor,disposeActor} from './actor-clone.js';
import {MODEL,preloadModel,useModel} from './model-loader.js';
import * as THREE from 'three';

export const EXTRA_ANIMS=['anim_tools','anim_simulation','anim_general'];
for(const name of EXTRA_ANIMS)preloadModel(MODEL(name));

// 정적 소품: fit = 가로 최대 길이, height = 높이 중 하나로 크기를 맞추고 바닥을 y=0에 둔다
export function Prop({name,fit,height,position=[0,0,0],rotation=0,onClick,onPointerOver,onPointerOut}){
  const {scene}=useModel(MODEL(name));
  const obj=useMemo(()=>{
    const c=scene.clone(true);
    c.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});
    const b=new THREE.Box3().setFromObject(c),s=new THREE.Vector3();b.getSize(s);
    const k=fit?fit/Math.max(s.x,s.z):height?height/s.y:1;
    c.scale.setScalar(k);c.position.y=-b.min.y*k;
    return c;
  },[scene,fit,height]);
  return <group position={position} rotation-y={rotation} onClick={onClick} onPointerOver={onPointerOver} onPointerOut={onPointerOut}><primitive object={obj}/></group>;
}

const ONCE=new Set(['Hit_A','Death_A','1H_Melee_Attack_Chop','Cheer','Interact','Spellcast_Shoot','Spawn_Ground_Skeletons','Taunt','Waving']);
export function Actor({name,base='Idle',shot,height=1.7,hide=[],tint,color,show=[],tool,toolModel,timeScale=1,onImpact,debugKey,...rest}){
  const {scene,animations:own}=useModel(MODEL(name));
  const extras=EXTRA_ANIMS.map(name=>useModel(MODEL(name)));
  const toolGltf=useModel(MODEL(toolModel||'t_hammer'));
  // 원래 동작이 우선, 같은 이름이 없을 때만 새 동작(트랙의 T-Pose 제외)
  const animations=useMemo(()=>{const names=new Set(own.map(a=>a.name));return [...own,...extras.flatMap(e=>e.animations).filter(a=>a.name!=='T-Pose'&&!names.has(a.name)&&(names.add(a.name),true))];},[own,...extras]);
  const obj=useMemo(()=>buildActor(scene,{height,hide,show,tint,color,tool,toolScene:toolModel?toolGltf.scene:null}),[scene,color,show.join(),tool,toolModel,toolGltf]);
  useEffect(()=>()=>disposeActor(obj),[obj]);
  const ref=useRef();
  const {actions,mixer}=useAnimations(animations,ref);
  const sw=useRef({y:null,peak:-1e9,down:false}),wp=useMemo(()=>new THREE.Vector3(),[]);
  useFrame(({clock})=>{
    const hd=obj.userData.hand;if(!onImpact||!hd)return;
    hd.getWorldPosition(wp);const s=sw.current;const y=wp.y;
    if(s.y!==null){
      if(y<s.y-1e-4){s.down=true;}
      else if(y>s.y+1e-4){if(s.down&&s.peak-s.y>0.08*height)onImpact(clock.elapsedTime);if(s.down)s.peak=s.y;s.down=false;}
      if(!s.down)s.peak=Math.max(s.peak,y);
    }
    s.y=y;
  });
  const cur=useRef(null),busy=useRef(false),baseRef=useRef(base);
  const play=(n,once)=>{
    const a=actions[n];if(!a)return;
    const prev=cur.current;
    a.reset();a.setLoop(once?THREE.LoopOnce:THREE.LoopRepeat,once?1:Infinity);a.clampWhenFinished=!!once;
    a.fadeIn(0.15).play();if(prev&&prev!==a)prev.fadeOut(0.15);cur.current=a;
    // 개발 화면에서만: 지금 재생 중인 동작 이름 기록(시험용, 빌드에는 빠짐)
    if(import.meta.env.DEV&&debugKey)((window.__actorAnims||={})[debugKey]={name:n,once:!!once,loop:a.loop===THREE.LoopOnce?'once':'repeat',at:Date.now()});
  };
  useEffect(()=>{baseRef.current=base;if(!busy.current)play(base,false);},[base,actions]);
  useEffect(()=>{if(mixer)mixer.timeScale=timeScale;},[mixer,timeScale]);
  useEffect(()=>{
    if(!shot||!actions[shot.name])return;
    busy.current=true;play(shot.name,ONCE.has(shot.name));
    const f=e=>{if(e.action===actions[shot.name]){busy.current=false;if(shot.name!=='Death_A')play(baseRef.current,false);}};
    mixer.addEventListener('finished',f);return ()=>mixer.removeEventListener('finished',f);
  },[shot?.id]);
  return <group ref={ref} {...rest}><primitive object={obj}/></group>;
}

// 압축(정수 양자화)된 좌표를 실수로 풀어야 행렬 변환이 깨지지 않는다
function toFloat(src){
  const g=new THREE.BufferGeometry();
  for(const [k,a] of Object.entries(src.attributes)){const n=a.count,s=a.itemSize,arr=new Float32Array(n*s);for(let i=0;i<n;i++)for(let j=0;j<s;j++)arr[i*s+j]=a.getComponent(i,j);g.setAttribute(k,new THREE.BufferAttribute(arr,s));}
  if(src.index)g.setIndex(src.index.clone());
  return g;
}
function hexMesh(scene){let mesh=null;scene.updateMatrixWorld(true);scene.traverse(o=>{if(o.isMesh&&!mesh)mesh=o;});const g=toFloat(mesh.geometry);g.applyMatrix4(mesh.matrixWorld);g.computeBoundingBox();return {g,mat:mesh.material};}
export function HexGround({x0=-36,x1=32,z0=-20,z1=22,size=3,water}){
  const {scene}=useModel(MODEL('hex_grass'));
  const {scene:wscene}=useModel(MODEL('h_hex_water'));
  const ref=useRef(),wref=useRef();
  const data=useMemo(()=>{
    const {g,mat}=hexMesh(scene);const bb=g.boundingBox,w=bb.max.x-bb.min.x,d=bb.max.z-bb.min.z,k=size/Math.min(w,d);
    g.scale(k,k,k);g.translate(0,-bb.max.y*k,0);
    const wm=hexMesh(wscene);wm.g.scale(k,k,k);wm.g.translate(0,-bb.max.y*k,0);
    const W=w*k,D=d*k,pts=[];
    if(W<=D){for(let r=0,z=z0;z<=z1;r++,z+=D*0.75)for(let x=x0+(r%2?W/2:0);x<=x1;x+=W)pts.push([x,z]);}
    else{for(let c=0,x=x0;x<=x1;c++,x+=W*0.75)for(let z=z0+(c%2?D/2:0);z<=z1;z+=D)pts.push([x,z]);}
    const wet=water?pts.filter(([x,z])=>water(x,z)):[];const dry=water?pts.filter(([x,z])=>!water(x,z)):pts;
    return {g,mat,pts:dry,wg:wm.g,wmat:wm.mat,wet};
  },[scene,wscene,size,water]);
  useLayoutEffect(()=>{
    const m=new THREE.Matrix4(),col=new THREE.Color();
    data.pts.forEach(([x,z],i)=>{m.makeTranslation(x,0,z);ref.current.setMatrixAt(i,m);const v=0.9+((Math.sin(x*12.9+z*78.2)*43758.5)%1+1)%1*0.18;col.setRGB(v,v,v*0.96);ref.current.setColorAt(i,col);});
    ref.current.instanceMatrix.needsUpdate=true;if(ref.current.instanceColor)ref.current.instanceColor.needsUpdate=true;
    if(wref.current){data.wet.forEach(([x,z],i)=>{m.makeTranslation(x,0,z);wref.current.setMatrixAt(i,m);});wref.current.instanceMatrix.needsUpdate=true;}
  },[data]);
  return (<group>
    <instancedMesh ref={ref} args={[data.g,data.mat,data.pts.length]} receiveShadow/>
    {data.wet.length>0&&<instancedMesh ref={wref} args={[data.wg,data.wmat,data.wet.length]} receiveShadow/>}
  </group>);
}
