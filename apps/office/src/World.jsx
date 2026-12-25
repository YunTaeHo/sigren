import {windowInFront} from './keep-focus.js';
import {useFixedWorkers,workerSeats,rememberWorkers} from './worker-seats.js';
import {plainName} from './person-text.js';
import {getRuntimeOwner} from '../../../shared/owner-config.js';
import {cameraMonitor} from './camera-monitor.js';
import {cameraMotion,cameraStep,ease} from './camera-motion.js';
import {isResident,jobOf,TEAMS} from '../../../shared/game-rules/teams.js';
import {OPEN_TEAMS} from '../../../shared/game-rules/default-roster.js';
import {GUEST_SIGN,guestSign} from './plaza-guests.js';
import {lookActivity,tagRank,tagText,compactTags} from './activity-look.js';
import {activityFor} from './village-activity.js';
import {turnToward} from './turn.js';
import {doingLine} from './doing.js';
import SectionBoundary from './SectionBoundary.jsx';
import {clearFailedModels,isModelFailure} from './model-loader.js';
import {Suspense,memo,useMemo,useRef,useState,useEffect,useLayoutEffect,useCallback} from 'react';
import {useFrame,useThree} from '@react-three/fiber';
import {Html,OrbitControls,Sky} from '@react-three/drei';
import {restLook,WAVE,waveDelay,hash} from './rest-anim.js';
import {HDRLoader} from 'three/examples/jsm/loaders/HDRLoader.js';
import {EffectComposer,Bloom,Vignette} from '@react-three/postprocessing';
import * as THREE from 'three';
import {Prop,Actor,HexGround} from './kit.jsx';
import './kit-preload.js';
import {assignLooks,separateNeighbors,lookParts,jobFor,toolOf,WorkStation,SigrenYard,HIT_ANIMS} from './Workshop.jsx';
// 세션 키 → 고유 겉모습(마을 전체 기준으로 겹치지 않게 배정)
let LOOKS={};
// 주소 ?workshop=1 : 모든 AI가 일하는 모습으로 보이는 미리보기(화면 확인용, 상태는 안 바뀜)
const PREVIEW_WORK=typeof location!=='undefined'&&new URLSearchParams(location.search).get('workshop')==='1';
const lookFor=k=>LOOKS[k]||assignLooks([k])[k];

export const DIST={
  staff:   {pos:[-22,0,-18],b:'b_staff',  fit:4.8,label:'실장실',  role:'pm', hero:'mage'},
  dev:     {pos:[0,0,-27],  b:'b_dev',    fit:5.6,  label:'개발팀',        role:'dev',hero:'barbarian'},
  qa:      {pos:[22,0,-18], b:'b_qa',     fit:4.9,label:'검증팀(QA)',    role:'qa', hero:'rogue'},
  research:{pos:[-37,0,0],  b:'b_research',fit:4.5, label:'리서치팀'},
  plan:    {pos:[37,0,0],   b:'b_plan',   fit:5.3,  label:'기획·지표팀'},
  cs:      {pos:[-27,0,21], b:'b_cs',     fit:4.9,label:'문의팀'},
  safety:  {pos:[-9,0,29],  b:'b_safety', fit:4.9,  label:'안전팀'},
  review:  {pos:[10,0,29],  b:'b_review', fit:6.2,label:'리뷰팀'},
  pay:     {pos:[28,0,21],  b:'b_pay',    fit:6.2,  label:'살림팀'},
  sigren:  {pos:[-44,0,-17],b:'b_lumber', fit:5.6,  label:'시그렌 제작팀 공방'},
  misc:    {pos:[44,0,-17], b:'b_misc',   fit:5,  label:'새 부서 부지',site:true},
};
const OPEN_DISTRICTS=Object.keys(DIST).filter(id=>OPEN_TEAMS.has(id));
export const isShownDistrict=(id,people=[])=>OPEN_TEAMS.has(id)||people.length>0;
const NO_GUESTS={isUnsure:false,guests:[],more:0};
export const PLAZA={meet:[6.2,0,2.6],ops:[-12,0,-8],castle:[0,0,-5],board:[-9,0,4],guild:[10,0,-5],chests:[8,0,6],archive:[15,0,11],well:[-3,0,9],digest:[-3,0,10.2],start:[0,0,12],lawn:[-10,0,15],lawnEdge:[-6,0,15.6]};
const RING=[[-22,-11],[0,-19],[22,-11],[31,2],[24,14],[9,21],[-8,21],[-23,14],[-31,2]];
const HIDE={knight:['1H_Sword_Offhand','Rectangle_Shield','Round_Shield','Spike_Shield','2H_Sword'],mage:['Spellbook','Spellbook_open','1H_Wand'],barbarian:['1H_Axe_Offhand','Barbarian_Round_Shield','2H_Axe','Mug'],rogue:['Knife_Offhand','1H_Crossbow','2H_Crossbow','Throwable'],rogue_hooded:['Knife_Offhand','1H_Crossbow','2H_Crossbow','Throwable']};
const tmp=new THREE.Vector3(),tmp2=new THREE.Vector3();
const rnd=s=>{const x=Math.sin(s*127.1)*43758.5453;return x-Math.floor(x);};
// 건물 앞(광장 쪽) 기준점
export function front(id,dist=4.6){const p=DIST[id].pos;const l=Math.hypot(p[0],p[2])||1;return [p[0]-p[0]/l*dist,0,p[2]-p[2]/l*dist];}
const RING_PTS=new THREE.CatmullRomCurve3(RING.map(([x,z])=>new THREE.Vector3(x,0,z)),true).getSpacedPoints(240);
const segDist=(x,z,a,b)=>{const dx=b[0]-a[0],dz=b[2]-a[2];const t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[2])*dz)/(dx*dx+dz*dz||1)));return Math.hypot(x-a[0]-dx*t,z-a[2]-dz*t);};
const SPOKES=OPEN_DISTRICTS.map(id=>{const f=front(id,3);const l=Math.hypot(f[0],f[2]);return [[f[0]/l*7,0,f[2]/l*7],f];});
export function roadGap(x,z){let m=1e9;for(const p of RING_PTS)m=Math.min(m,Math.hypot(p.x-x,p.z-z)-1.1);for(const [a,b] of SPOKES)m=Math.min(m,segDist(x,z,a,b)-0.8);return m;}
export const PONDS=[{c:[-17.5,5.5],r:3.4},{c:[17,-5.5],r:2.9}];
export const isWater=(x,z)=>PONDS.some(p=>Math.hypot(x-p.c[0],z-p.c[1])<p.r);
const pondGap=(x,z)=>Math.min(...PONDS.map(p=>Math.hypot(x-p.c[0],z-p.c[1])-p.r));

// 3D 장면 안에서는 일반 화면 요소를 직접 그릴 수 없어 현장에 표지판을 띄운다.
function ScenePart({pos,children}){
  const [x,y,z]=pos;
  const sign=text=><Label pos={[x,y+2,z]}>{text}</Label>;
  return (
    <SectionBoundary fallback={sign} canRetry={isModelFailure} beforeRetry={clearFailedModels}>
      <Suspense fallback={null}>{children}</Suspense>
    </SectionBoundary>
  );
}

const EDGE=6;
export function edgeShift(left,right,W){const c=(left+right)/2;if(c<0||c>W)return 0;if(right-left>W-EDGE*2)return EDGE-left;if(left<EDGE)return EDGE-left;if(right>W-EDGE)return W-EDGE-right;return 0;}
export function edgeShiftY(top,bottom,H,barBottom){const c=(top+bottom)/2;if(c<0||c>H)return 0;return top<barBottom+EDGE?barBottom+EDGE-top:0;}
export const PIXEL_CAP=3840*2160;
export function cappedDpr(w,h,base){if(!w||!h)return base;return Math.max(1,Math.min(base,Math.sqrt(PIXEL_CAP/(w*h))));}
// 캔버스 dpr 설정값: 기기 배율(최대 base)을 쓰되 화면이 크면 상한까지 낮춘다. Canvas가 매번 dpr을 다시 적용하므로 설정값 자체를 바꾼다
export function worldDpr(base=2){if(typeof window==='undefined')return base;const d=Math.min(base,window.devicePixelRatio||1);return Math.round(cappedDpr(window.innerWidth,window.innerHeight,d)*100)/100;}
function EdgeFitter(){
  const tick=useRef(0);
  useFrame(()=>{if((tick.current++)%3)return;const W=window.innerWidth,H=window.innerHeight;
    const bar=document.querySelector('.hud2')?.getBoundingClientRect().bottom||0;const placed=[];
    for(const el of document.querySelectorAll('.map-label,.npc-tag')){const cx=+(el.dataset.dx||0),cy=+(el.dataset.dy||0);const b=el.getBoundingClientRect();if(!b.width)continue;
      const L=b.left-cx,R=b.right-cx,T=b.top-cy,B=b.bottom-cy;
      const dx=Math.round(edgeShift(L,R,W));let dy=Math.round(edgeShiftY(T,B,H,bar));
      if(dy){for(let k=0;k<6;k++){const hit=placed.find(p=>p.l<R+dx&&p.r>L+dx&&p.t<B+dy&&p.b>T+dy);if(!hit)break;dy=Math.round(hit.b+3-T);}placed.push({l:L+dx,r:R+dx,t:T+dy,b:B+dy});}
      if(dx!==cx||dy!==cy){el.dataset.dx=dx;el.dataset.dy=dy;el.style.translate=dx||dy?`${dx}px ${dy}px`:'';}}});
  return null;
}
function Label({pos,children,cls='',onClick}){
  const content=onClick
    ?<button type="button" className="map-label-btn" onClick={event=>{event.stopPropagation();onClick();}}>{children}</button>
    :<span>{children}</span>;
  return (
    <Html position={pos} center zIndexRange={[20,0]} className={`map-label ${cls} ${onClick?'click':''}`} style={{pointerEvents:onClick?'auto':'none'}}>
      {content}
    </Html>
  );
}

// ── 길 ───────────────────────────────────────────────
function Roads(){
  const {geos,dots}=useMemo(()=>{
    const ring=new THREE.CatmullRomCurve3(RING.map(([x,z])=>new THREE.Vector3(x,0,z)),true);
    const spokes=OPEN_DISTRICTS.map(id=>{const f=front(id,3);const l=Math.hypot(f[0],f[2]);return new THREE.LineCurve3(new THREE.Vector3(f[0]/l*7,0,f[2]/l*7),new THREE.Vector3(f[0],0,f[2]));});
    return {geos:[new THREE.TubeGeometry(ring,320,1.1,8,true),...spokes.map(c=>new THREE.TubeGeometry(c,8,0.8,8,false))],dots:ring.getSpacedPoints(110)};
  },[]);
  const g=useRef();
  useFrame(({clock})=>{if(!g.current)return;const t=clock.elapsedTime;g.current.children.forEach((m,i)=>{m.material.opacity=0.12+0.45*Math.max(0,Math.sin(t*2.4-i*0.3));});});
  return (<group>
    {geos.map((geo,i)=><mesh key={i} geometry={geo} scale={[1,0.05,1]} position={[0,0.04,0]} receiveShadow><meshStandardMaterial color="#d8b77a" roughness={1}/></mesh>)}
    <mesh rotation-x={-Math.PI/2} position={[0,0.035,0]} receiveShadow><circleGeometry args={[11,48]}/><meshStandardMaterial color="#cdb58a" roughness={1}/></mesh>
    <group ref={g}>{dots.map((p,i)=><mesh key={i} position={[p.x,0.1,p.z]} rotation-x={-Math.PI/2}><circleGeometry args={[0.12,8]}/><meshBasicMaterial color="#fff4c2" transparent opacity={0.3}/></mesh>)}</group>
  </group>);
}

const TREE_KINDS=['h_trees_A_large','h_trees_A_medium','h_trees_B_large','h_trees_B_medium','h_trees_A_small','h_tree_single_A','h_tree_single_B'];
const IN_TREES=['h_tree_single_A','h_tree_single_B','h_trees_A_small'];
const ROCK_KINDS=['h_rock_single_A','h_rock_single_C','h_rock_single_E'];
function Scenery(){
  const items=useMemo(()=>{
    const out=[];const busy=[...Object.values(DIST).map(d=>d.pos),...Object.values(PLAZA)];
    const free=(x,z,b,r)=>Math.hypot(x,z)>12.5&&!busy.some(p=>Math.hypot(p[0]-x,p[2]-z)<b)&&roadGap(x,z)>r&&pondGap(x,z)>1.2&&Math.abs(x)<55&&Math.abs(z)<39;
    // 고리 길 안쪽(빈 풀밭)과 바깥 숲을 따로 채운다(바깥이 먼저 다 쓰지 않게)
    const budget={in:24,out:130},used={in:0,out:0};
    for(let i=0;i<1600;i++){
      const cx=-54+rnd(i+31)*108,cz=-38+rnd(i+977)*76;const zone=Math.hypot(cx,cz)<27?'in':'out';if(used[zone]>=budget[zone])continue;if(!free(cx,cz,zone==='in'?7:8,zone==='in'?2.4:2.4))continue;
      const n=zone==='in'?2+Math.floor(rnd(i+5)*2):3+Math.floor(rnd(i+5)*4);
      for(let j=0;j<n;j++){const a=rnd(i*7+j)*6.28,r=j?1.2+rnd(i*3+j)*2.2:0;const x=cx+Math.cos(a)*r,z=cz+Math.sin(a)*r;if(!free(x,z,zone==='in'?5.5:6.8,1.2))continue;
        const kinds=zone==='in'?IN_TREES:TREE_KINDS;const kind=kinds[Math.floor(rnd(i*11+j)*kinds.length)];used[zone]++;out.push({k:`t${i}_${j}`,name:kind,pos:[x,0,z],rot:rnd(i+j+9)*6.28,height:zone==='in'?1.5+rnd(j+i)*0.6:kind.includes('small')||kind.includes('single')?1.8+rnd(j+i)*0.8:2.4+rnd(i-j)*1.1});}
    }
    for(let i=0;i<300&&out.filter(o=>o.rock).length<28;i++){const x=-52+rnd(i+4001)*104,z=-37+rnd(i+6007)*74;if(!free(x,z,6.5,1))continue;
      out.push({k:'r'+i,rock:1,name:ROCK_KINDS[i%3],pos:[x,0,z],rot:rnd(i)*6.28,fit:0.5+rnd(i+1)*0.7});}
    return out;
  },[]);
  return (<group>
    {items.map(t=><Prop key={t.k} name={t.name} fit={t.fit} height={t.height} position={t.pos} rotation={t.rot}/>)}
    {PONDS.map((p,i)=><group key={'p'+i}>
      {[0,1,2].map(j=>{const a=rnd(i*5+j)*6.28,r=p.r*0.45*rnd(j+2);return <Prop key={j} name="h_waterlily_A" fit={0.8} position={[p.c[0]+Math.cos(a)*r,-0.18,p.c[1]+Math.sin(a)*r]} rotation={a}/>;})}
      {Array.from({length:7}).map((_,j)=>{const a=j/7*6.28+i;return <Prop key={'e'+j} name={j%3?'h_rock_single_C':'h_waterplant_A'} fit={j%3?0.6:0.9} position={[p.c[0]+Math.cos(a)*(p.r+0.5),0,p.c[1]+Math.sin(a)*(p.r+0.5)]} rotation={a}/>;})}
    </group>)}
    {Array.from({length:22}).map((_,i)=>{const a=i/22*Math.PI*2;const name=['h_mountain_A_grass_trees','h_hills_A_trees','mountain','h_hill_single_A'][i%4];return <Prop key={'m'+i} name={name} fit={name==='h_hill_single_A'?7:10+rnd(i)*5} position={[Math.cos(a)*61,0,Math.sin(a)*45]} rotation={rnd(i+2)*6}/>;})}
    <Clouds/>
  </group>);
}
function Clouds(){
  const g=useRef();
  useFrame((_,dt)=>{if(!g.current)return;g.current.children.forEach((c,i)=>{c.position.x+=dt*(0.4+i*0.08);if(c.position.x>60)c.position.x=-60;});});
  return <group ref={g}>{[0,1,2,3,4,5].map(i=><Prop key={i} name="cloud" fit={4+i*0.6} position={[-60+i*22,20+i%2*3,-30+i*9]}/>)}</group>;
}

// 낮은 장식 묶음(클릭·E 대상 없음)
function LowDecor({at,items}){return <group>{items.map(([n,fit,o,r],i)=><Prop key={i} name={n} fit={fit} position={[at[0]+o[0],0,at[2]+o[2]]} rotation={r}/>)}</group>;}
function Plaza({turnCount,onCastle}){
  const P=PLAZA;
  return (<group>
    <Prop name="castle" fit={8} position={P.castle} onClick={e=>{e.stopPropagation();onCastle();}}/>
    <Label pos={[P.castle[0],8.6,P.castle[2]]} cls="board" onClick={onCastle}>
      👑 대표실 · {getRuntimeOwner().name}{turnCount?` · 내 차례 ${turnCount}`:''}</Label>
    <LowDecor at={P.ops} items={[['h_trees_A_small',1.6,[-0.8,0,-0.6],0.4],['k_log',1.2,[1,0,0.6],1.1],['h_rock_single_C',0.9,[0.2,0,1.4],0.3]]}/>
    <Prop name="k_fountain" fit={3.6} position={[0,0,3.5]}/>
    <Prop name="k_stall_red" fit={2.4} position={[-11.5,0,7]} rotation={0.8}/><Prop name="k_stall_green" fit={2.4} position={[-6.5,0,8.6]} rotation={0.3}/>
    <Prop name="k_cart" fit={2} position={[12,0,2]} rotation={-1.2}/><Prop name="k_bench" fit={1.8} position={[3.6,0,8.4]} rotation={Math.PI}/>
    {[[-8,-2],[8,-2.5],[-7.5,10],[7.5,10],[0,12.5]].map(([x,z],i)=><Prop key={'l'+i} name="k_lantern" height={2.2} position={[x,0,z]}/>)}
    <Prop name="market" fit={3.4} position={P.board} rotation={0.6}/>
    <group position={P.guild} rotation={[0,-0.6,0]}><GuildBoardProp/></group>
    <LowDecor at={P.guild} items={[['h_trees_A_small',1.7,[1.6,0,-1.4],1.2],['barrel',0.8,[-2,0,0.2],0],['crate',0.8,[-1.7,0,0.9],0.5]]}/>
    <group position={P.chests}><Chest/></group>
    <Prop name="home_b" fit={3.6} position={P.archive} rotation={-0.8}/><Prop name="crate" fit={1} position={[P.archive[0]-2.4,0,P.archive[2]-0.6]}/><Prop name="barrel" fit={0.8} position={[P.archive[0]-2.2,0,P.archive[2]+0.8]}/>
    <Prop name="barrel" fit={0.8} position={[4,0,-1]}/><Prop name="crate" fit={0.9} position={[4.8,0,-0.4]} rotation={0.6}/><Prop name="sack" fit={0.7} position={[-4.4,0,-0.6]}/>
    <Prop name="flag" height={3} position={[-5.5,0,-1.5]}/><Prop name="flag" height={3} position={[5.5,0,-1.5]}/>
  </group>);
}
const BOARD_NOTES=[
  {color:'#f4ead8',at:[-1.05,0.22],tilt:0.05},{color:'#f3df86',at:[-0.32,0.24],tilt:-0.04},
  {color:'#f4ead8',at:[0.4,0.21],tilt:0.03},{color:'#d9a86c',at:[1.08,0.24],tilt:-0.06},
  {color:'#d9a86c',at:[-1.08,-0.25],tilt:-0.04},{color:'#f4ead8',at:[-0.36,-0.23],tilt:0.05},
  {color:'#f3df86',at:[0.38,-0.25],tilt:-0.03},{color:'#f4ead8',at:[1.05,-0.23],tilt:0.04},
];
function GuildBoardProp(){
  return (<group>
    {[-1.6,1.6].map(x=><mesh key={x} castShadow position={[x,0.85,0]}><boxGeometry args={[0.16,1.7,0.16]}/><meshStandardMaterial color="#6b4a2b"/></mesh>)}
    <mesh castShadow position={[0,1.1,0]}><boxGeometry args={[3.2,1.18,0.12]}/><meshStandardMaterial color="#7a5232"/></mesh>
    <mesh position={[0,1.1,0.062]}><planeGeometry args={[3.0,1.0]}/><meshStandardMaterial color="#c98d55" roughness={0.9}/></mesh>
    {BOARD_NOTES.map(({color,at,tilt})=><mesh key={at.join()} position={[at[0],1.1+at[1],0.066]} rotation={[0,0,tilt]}>
      <planeGeometry args={[0.56,0.36]}/><meshStandardMaterial color={color} roughness={0.9}/>
    </mesh>)}
    <mesh castShadow position={[0,1.78,0]}><boxGeometry args={[3.6,0.12,0.5]}/><meshStandardMaterial color="#2f5f8a"/></mesh>
  </group>);
}
function Chest(){
  return (<group position={[0,0.25,0]}>
    <mesh castShadow><boxGeometry args={[0.56,0.38,0.4]}/><meshStandardMaterial color="#5a4a3a"/></mesh>
    <mesh position={[0,0.22,0]}>
      <boxGeometry args={[0.58,0.09,0.42]}/><meshStandardMaterial color="#ffd166" emissive="#ffd166" emissiveIntensity={0.05}/>
    </mesh>
  </group>);
}

const YARD_PROPS={staff:['h_crate_A_big','h_bucket_water'],dev:['h_resource_lumber','h_ladder','h_crate_long_A'],qa:['h_crate_A_big','h_pallet','h_bucket_water'],research:['h_crate_long_A','h_wheelbarrow'],
  plan:['h_pallet','h_crate_A_big'],cs:['h_crate_A_big','h_wheelbarrow','h_bucket_water'],safety:['h_resource_stone','h_crate_long_A'],review:['h_pallet','h_crate_A_big'],pay:['h_crate_A_big','h_crate_long_A','h_wheelbarrow'],sigren:['h_resource_lumber','h_wheelbarrow']};
const PROP_FIT={h_crate_A_big:0.9,h_crate_long_A:1.3,h_bucket_water:0.5,h_pallet:1.2,h_ladder:1.6,h_resource_lumber:1.4,h_resource_stone:1.2,h_wheelbarrow:1.3};
function DistrictYard({id,color}){
  const f=front(id,4.6);const p=DIST[id].pos;const l=Math.hypot(p[0],p[2])||1;const side=[-p[2]/l,p[0]/l],out=[p[0]/l,p[2]/l];
  const half=DIST[id].fit*0.5;
  const pole=[p[0]-out[0]*1.2+side[0]*(half+1.6),0,p[2]-out[1]*1.2+side[1]*(half+1.6)];
  const props=(YARD_PROPS[id]||[]).map((n,i)=>{const sd=-(half+1.3+i*0.2),back=0.6-i*1.3;return {n,pos:[p[0]+side[0]*sd+out[0]*back,0,p[2]+side[1]*sd+out[1]*back],rot:rnd(hash(id)+i)*6.28};});
  return (<group>
    <mesh rotation-x={-Math.PI/2} position={[f[0],0.035,f[2]]} receiveShadow><circleGeometry args={[4.4,40]}/><meshStandardMaterial color={color} transparent opacity={0.16} roughness={1}/></mesh>
    <mesh rotation-x={-Math.PI/2} position={[f[0],0.04,f[2]]}><ringGeometry args={[4.25,4.45,48]}/><meshBasicMaterial color={color} transparent opacity={0.45}/></mesh>
    <group position={pole}>
      <mesh position={[0,1.6,0]} castShadow><cylinderGeometry args={[0.06,0.07,3.2,8]}/><meshStandardMaterial color="#6e4a2b"/></mesh>
      <mesh position={[0.42,2.75,0]} castShadow><boxGeometry args={[0.8,0.55,0.03]}/><meshStandardMaterial color={color} roughness={0.8}/></mesh>
      <mesh position={[0,3.25,0]}><sphereGeometry args={[0.09,10,8]}/><meshStandardMaterial color="#d8b25a" metalness={0.4}/></mesh>
    </group>
    {props.map((q,i)=><Prop key={i} name={q.n} fit={PROP_FIT[q.n]||1} position={q.pos} rotation={q.rot}/>)}
  </group>);
}
const SKY_HDR='env/sky_kloofendal_1k.hdr';
function SkyPhoto({onReady}){
  const {scene,gl}=useThree();
  useEffect(()=>{let dead=false;const pm=new THREE.PMREMGenerator(gl);let tex=null,env=null;
    new HDRLoader().load(`${import.meta.env.BASE_URL}${SKY_HDR}`,t=>{if(dead){t.dispose();return;}
      t.mapping=THREE.EquirectangularReflectionMapping;tex=t;env=pm.fromEquirectangular(t).texture;
      scene.background=t;scene.backgroundIntensity=1.05;scene.backgroundRotation.set(0,1.1,0);
      scene.environment=env;scene.environmentIntensity=0.28;scene.environmentRotation.set(0,1.1,0);onReady?.(true);},undefined,()=>onReady?.(false));
    return ()=>{dead=true;if(scene.background===tex)scene.background=null;if(scene.environment===env)scene.environment=null;tex?.dispose();env?.dispose();pm.dispose();};},[scene,gl]);
  return null;
}
// 건물 모델의 높이/가로 비율(모델 파일에서 잼) → 이름표를 지붕 바로 위에
const B_HEIGHT={staff:1.42,dev:0.77,qa:1.07,research:1.31,plan:0.89,cs:1.05,safety:1.05,review:0.55,pay:0.59,sigren:0.77,misc:1.09};
const STAGES=['stage_a','stage_b','scaffold'];
function Building({id,d,count,working,stuck,onClick}){
  const key='sigren-built:'+id;
  const need=d.site?count>0:true;
  const [stage]=useState(3);
  const rot=Math.atan2(-d.pos[0],-d.pos[2]);
  const fit=d.fit*(1+Math.min(count,12)*0.02);
  const [x,,z]=d.pos;
  if(d.site&&!count)return (<group>
    <Prop name="stage_a" fit={4.5} position={d.pos} rotation={rot}/>
    <Label pos={[x,2.6,z]}>🪧 빈 부지 · 분류 안 된 AI가 생기면 새 부서를 짓습니다</Label>
  </group>);
  const building=stage>=3;
  const f=front(id,2.2);const l=Math.hypot(d.pos[0],d.pos[2])||1;const nx=-d.pos[2]/l*2.6,nz=d.pos[0]/l*2.6;
  return (<group>
    {building&&<><Prop name={hash(id)%2?'k_banner_red':'k_banner_green'} height={2.6} position={[f[0]+nx,0,f[2]+nz]} rotation={rot}/><Prop name="k_lantern" height={2} position={[f[0]-nx,0,f[2]-nz]}/></>}
    <group onClick={e=>{e.stopPropagation();onClick?.();}}>
      {building?<Prop name={d.b} fit={fit} position={d.pos} rotation={rot}/>:<Prop key={stage} name={STAGES[stage]} fit={d.fit*0.9} position={d.pos} rotation={rot}/>}
    </group>
    {!building&&<Html position={[x,4.5,z]} center zIndexRange={[24,0]} style={{pointerEvents:'none'}}><div className="build-pop">🔨 건축 중 {Math.round((stage+1)/3*100)}%</div></Html>}
    <Label pos={[x,d.fit*(B_HEIGHT[id]||1)+0.9,z]} cls="station" onClick={onClick}>{d.label}{d.site?' (새로 지음)':''} <span className="dim2">· {count}명</span>{working?<i className="ok"> · 작업 {working}</i>:null}{stuck?<b> · 멈춤 {stuck}</b>:null}</Label>
  </group>);
}

// 머리 위 이름표: 앞 꼬리표([루틴] 등)는 떼고 짧게
const npcName=s=>s?String(s.name||'').replace(/^(\[[^\]]*\]\s*)+/,'').replace(/\s*· 장부$/,'').slice(0,14):'';
const tagName=s=>`${s.head?'👑 ':''}${npcName(s)}`;
const PLACE=Object.fromEntries(TEAMS.map(t=>[t.id,t.label]));
function Worker({s,pos,face,onClick,dept,act,compact,selected}){
  const look=lookFor(s.key);const model=look.body;
  const working=act?act.pose==='work':(s.zone==='work'||PREVIEW_WORK);
  const job=working?jobFor(dept,s.key,s):null;
  const {hide:lh,show:ls}=lookParts(look,working);
  const show=job?.show?.[model]||ls;
  const rest=restLook(act,s.key||s.name);
  if(import.meta.env.DEV)(window.__actKinds||={})[s.key]={kind:act?.kind??null,anim:act?.anim??null,job:job?.anim??null,rest:rest?.base??null,wave:!!rest?.wave};
  const base=rest?rest.base:job?job.anim:act?.anim||'Idle';
  // 손 흔들기는 서 있는 쉬는 사람만, 가끔 한 번씩(Actor에서 1회 재생 후 쉬는 동작으로 돌아감)
  const [wave,setWave]=useState(null);
  // 쉬기가 끝나면 지난 손 흔들기를 지워, 다시 쉴 때 바로 재생되지 않게
  useEffect(()=>{setWave(null);if(!rest?.wave)return;let n=0,t;const go=()=>{t=setTimeout(()=>{setWave({name:WAVE,id:Date.now()});n++;go();},waveDelay(s.key||s.name,n));};go();return ()=>{clearTimeout(t);setWave(null);};},[rest?.wave,s.key,s.name]);
  const [hover,setHover]=useState(false);
  const hit=useRef({t:-99});const onImpact=useCallback(t=>{hit.current.t=t;},[]);
  return (<group position={pos} rotation-y={face} onClick={e=>{e.stopPropagation();onClick?.();}} onPointerOver={e=>{e.stopPropagation();setHover(true);document.body.style.cursor='pointer';}} onPointerOut={()=>{setHover(false);document.body.style.cursor='';}}>
    <Actor key={model+(job?.tool||job?.toolModel||'')+show.join()+lh.join()} name={model} base={base} shot={rest?.wave?wave:null} debugKey={s.key} height={1.45} hide={[...(HIDE[model]||[]),...lh]} show={show} color={look.color} tool={toolOf(job?.tool)} toolModel={job?.toolModel} timeScale={act?.pose==='still'?0:(job?.speed||1)} onImpact={job&&HIT_ANIMS.has(job.anim)?onImpact:undefined}/>
    {job&&<WorkStation kind={job.station} hit={job&&HIT_ANIMS.has(job.anim)?hit.current:null}/>}
    <mesh rotation-x={-Math.PI/2} position={[0,0.05,0]}><ringGeometry args={[0.38,0.5,20]}/><meshBasicMaterial color={act?act.color:s.zone==='work'?'#3ddc97':s.zone==='alert'?'#ff5d6c':s.zone==='wait'?'#ffb547':'#6b7a90'} transparent opacity={0.8}/></mesh>
    {!act&&s.zone==='alert'&&<Html position={[0,2.2,0]} center zIndexRange={[19,0]} style={{pointerEvents:'none'}}><div className="stuck-mark">!</div></Html>}
    {act?<Html position={[0,1.95,0]} center zIndexRange={[selected||hover?22:compact?16:18,0]} className={`npc-tag act k-${act.kind} ${compact&&!hover&&!selected?'compact':''} ${hover||selected?'hover open':''}`} style={{pointerEvents:'none'}}>
        <span className="act-mark" style={{background:act.color}} aria-label={act.label}>{act.mark}</span>{tagName(s)}{!compact||hover||selected?<span className="act-short">{hover||selected?act.label:tagText(act)}</span>:null}{s.unread?<span className="rk new" title="새 보고">✉</span>:null}
        {(hover||selected)&&<span className="doing">{act.detail?act.detail+' · ':''}{PLACE[dept]||'마을'}</span>}</Html>
      :<Html position={[0,1.95,0]} center zIndexRange={[18,0]} className={`npc-tag ${s.zone} ${hover?'hover':''}`} style={{pointerEvents:'none'}}>{job?`${job.emoji} `:''}{tagName(s)}{s.unread?<span className="rk new">새 보고</span>:null}{doingLine(s,46)?<span className="doing">{doingLine(s,46)}</span>:null}</Html>}
    {s.unread&&!act&&<Html position={[0,2.5,0]} center zIndexRange={[23,0]} style={{pointerEvents:'none'}}><div className="quest-mark">💬</div></Html>}
    <mesh position={[0,0.9,0]} visible={false}><cylinderGeometry args={[0.45,0.45,1.8,8]}/><meshBasicMaterial/></mesh>
  </group>);
}

function PlazaTable(){
  const wood=<meshStandardMaterial color="#9a6a3f" roughness={0.8}/>;
  return (<group position={PLAZA.meet}>
    <mesh position={[0,0.74,0]} castShadow receiveShadow><boxGeometry args={[1.5,0.1,3.0]}/>{wood}</mesh>
    {[[-0.6,-1.3],[0.6,-1.3],[-0.6,1.3],[0.6,1.3]].map(([x,z],index)=>(
      <mesh key={index} position={[x,0.36,z]} castShadow><boxGeometry args={[0.1,0.72,0.1]}/><meshStandardMaterial color="#6e4a2b"/></mesh>
    ))}
  </group>);
}

function Leader({ctl}){
  const g=useRef();const [base,setBase]=useState('Idle');const [shot,setShot]=useState(null);
  useEffect(()=>{ctl.current.setShot=s=>setShot({name:s,id:Date.now()});},[]);
  useFrame((_,dt)=>{
    const c=ctl.current,o=g.current;if(!o)return;
    const moving=c.step(cameraStep(dt));
    o.position.copy(c.pos);o.rotation.y=turnToward(o.rotation.y,c.heading,Math.min(1,dt*10));
    c.afterStep?.(dt);
    const want=moving?'Running_A':'Idle';if(want!==c.lastBase){c.lastBase=want;setBase(want);}
  });
  return (<group ref={g}>
    <Actor name="knight" base={base} shot={shot} height={1.85} hide={HIDE.knight}/>
    <mesh rotation-x={-Math.PI/2} position={[0,0.07,0]}><ringGeometry args={[0.6,0.82,32]}/><meshBasicMaterial color="#ffd166"/></mesh>
    <Html position={[0,2.6,0]} center zIndexRange={[21,0]} className="map-label me" style={{pointerEvents:'none'}}><span>👑 {getRuntimeOwner().name}</span></Html>
  </group>);
}

function Rig({mobile,ctl,talkOpen}){
  const {camera}=useThree();const c=useRef();const motion=useMemo(()=>cameraMotion(camera),[camera]);
  useLayoutEffect(()=>{motion.initialize(c.current,ctl.current,mobile);},[motion,ctl,mobile]);
  const monitor=useMemo(()=>cameraMonitor(),[camera]);
  const focused=talkOpen?'talk':false;
  useEffect(()=>{
    const orbit=c.current,element=orbit.domElement;
    const wheel=event=>{
      if(!event.deltaY)return;
      event.preventDefault();
      event.stopImmediatePropagation();
      monitor.manual();
      motion.wheel(orbit,ctl.current,event);
    };
    element.addEventListener('wheel',wheel,{capture:true,passive:false});
    return ()=>element.removeEventListener('wheel',wheel,true);
  },[motion,monitor,ctl]);
  useLayoutEffect(()=>{motion.focus(c.current,ctl.current,focused);},[motion,ctl,focused]);
  useFrame((_,dt)=>{
    const k=ctl.current;if(!c.current)return;k.freeCam=false;
    if(talkOpen)return;
    motion.applyZoom(c.current);
    const fov=mobile?50:42;
    if(camera.fov!==fov){
      camera.fov+= (fov-camera.fov)*ease(6,dt);
      if(Math.abs(fov-camera.fov)<0.01)camera.fov=fov;
      camera.updateProjectionMatrix();
    }
    if(!motion.restore(c.current,dt))k.freeCam=true;
  });
  useEffect(()=>{
    const k=ctl.current;
    k.afterStep=dt=>{
      if(!c.current)return;
      motion.follow(c.current,k,mobile,dt);
      monitor.sample(camera,c.current.target,dt,talkOpen?'talk':!k.freeCam?'return':k.follow?'follow':'manual');
    };
    return ()=>{k.afterStep=null;};
  },[mobile,motion,ctl,camera,monitor,talkOpen]);
  return <OrbitControls ref={c} makeDefault enableDamping enabled={!talkOpen} maxPolarAngle={Math.PI/2.4} minDistance={7} maxDistance={110} screenSpacePanning={false}
    onStart={()=>{monitor.manual();motion.manual(ctl.current);}}
    mouseButtons={{LEFT:THREE.MOUSE.PAN,MIDDLE:THREE.MOUSE.DOLLY,RIGHT:THREE.MOUSE.ROTATE}} touches={{ONE:THREE.TOUCH.PAN,TWO:THREE.TOUCH.DOLLY_PAN}}/>;
}

function useLeaderControl(){
  const ref=useRef(null);
  if(!ref.current){
    const keys=new Set();
    ref.current={pos:new THREE.Vector3(...PLAZA.start),heading:Math.PI,target:null,onArrive:null,follow:true,keys,lastBase:'Idle',camYaw:0,frozen:false,
      walkTo(p,onArrive,stopAt=1.6){this.target=new THREE.Vector3(p[0],0,p[2]);this.stopAt=stopAt;this.onArrive=onArrive||null;this.follow=true;},
      step(dt){
        if(this.frozen)return false;
        let dx=0,dz=0;
        if(keys.has('w')||keys.has('arrowup'))dz-=1;if(keys.has('s')||keys.has('arrowdown'))dz+=1;
        if(keys.has('a')||keys.has('arrowleft'))dx-=1;if(keys.has('d')||keys.has('arrowright'))dx+=1;
        const speed=keys.has('shift')?15:10;
        if(dx||dz){
          const cy=Math.cos(this.camYaw),sy=Math.sin(this.camYaw);
          const mx=dx*cy+dz*sy,mz=-dx*sy+dz*cy;const l=Math.hypot(mx,mz);
          this.pos.x+=mx/l*speed*dt;this.pos.z+=mz/l*speed*dt;this.heading=Math.atan2(mx,mz);
          this.target=null;this.onArrive=null;this.follow=true;
        }else if(this.target){
          tmp.copy(this.target).sub(this.pos);const d=tmp.length();
          if(d<=this.stopAt){this.target=null;const f=this.onArrive;this.onArrive=null;f?.();return false;}
          tmp.normalize();this.pos.addScaledVector(tmp,Math.min(d,speed*1.1*dt));this.heading=Math.atan2(tmp.x,tmp.z);
        }else return false;
        this.pos.x=THREE.MathUtils.clamp(this.pos.x,-52,52);this.pos.z=THREE.MathUtils.clamp(this.pos.z,-38,36);
        return true;
      }};
  }
  useEffect(()=>{
    const k=ref.current.keys;
    const typing=e=>/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)||e.target.isContentEditable;
    const CODE={KeyW:'w',KeyA:'a',KeyS:'s',KeyD:'d',ArrowUp:'arrowup',ArrowDown:'arrowdown',ArrowLeft:'arrowleft',ArrowRight:'arrowright',ShiftLeft:'shift',ShiftRight:'shift'};
    const down=e=>{if(typing(e)||windowInFront()||e.metaKey||e.ctrlKey||e.altKey)return;const key=CODE[e.code];if(key){k.add(key);e.preventDefault();}};
    const up=e=>{const key=CODE[e.code];if(key)k.delete(key);};
    const blur=()=>k.clear();
    window.addEventListener('keydown',down);window.addEventListener('keyup',up);window.addEventListener('blur',blur);
    return ()=>{window.removeEventListener('keydown',down);window.removeEventListener('keyup',up);window.removeEventListener('blur',blur);};
  },[]);
  return ref;
}

const ZR={wait:0,work:1,alert:2,idle:3,archive:4};
export const isRegular=s=>isResident(s);
export function worldLayout(model,now=Date.now(),fixed=false){
  const byTeam={};for(const id of Object.keys(DIST))byTeam[id]=[];
  for(const s of model.sessions){if(s.zone==='archive')continue;if(s.zone==='idle'&&!isRegular(s)&&(!s.updatedAt||now-s.updatedAt>3600e3))continue;(byTeam[s.team]||byTeam.misc).push(s);}
  const districts={};
  for(const [id,list] of Object.entries(byTeam)){
    list.sort((a,b)=>(Number(!!b.head)-Number(!!a.head))||(ZR[a.zone]-ZR[b.zone])||((b.updatedAt||0)-(a.updatedAt||0)));
    const f=front(id,4.2);const p=DIST[id].pos;const l=Math.hypot(p[0],p[2])||1;const nx=-p[2]/l,nz=p[0]/l;
    const seats=workerSeats(id,list,fixed);
    const slot=i=>{const row=Math.floor(i/4),k=i%4-1.5;return [f[0]+nx*k*3.4-p[0]/l*(row*3+0.8),0,f[2]+nz*k*3.4-p[2]/l*(row*3+0.8)];};
    const workers=seats.flatMap((person,seat)=>person?[{s:person,seat,pos:slot(seat),face:Math.atan2(-p[0],-p[2])}]:[]);
    const all=model.sessions.filter(s=>s.team===id&&s.zone!=='archive');
    districts[id]={
      id,slot,used:(workers.at(-1)?.seat??-1)+1,workers,
      more:Math.max(0,list.length-workers.length),
      count:all.length,
      working:all.filter(person=>person.zone==='work').length,
      stuck:all.filter(person=>person.zone==='alert').length,
    };
  }
  return {districts};
}

const UNCONNECTED_LOOK={kind:'unconnected',mark:'○',short:'말을 걸면 연결돼요',color:'#8a7a66',pose:'stand'};

function PlazaGuests({visitors,nearId,onOpen}){
  const sign=guestSign(visitors);
  return (<ScenePart pos={GUEST_SIGN}>
    {visitors.guests.map(guest=><Worker key={guest.id} dept="guest" s={guest.person} pos={guest.pos} face={0} act={guest.look}
      selected={nearId===guest.person.key} onClick={onOpen}/>)}
    {sign&&<Label pos={GUEST_SIGN} cls="board" onClick={onOpen}>{sign}</Label>}
  </ScenePart>);
}

function WorldSceneInner({visitors=NO_GUESTS,turnCount=0,boardOpen,model,mobile,onOpenSession,onOpenHuman,onPrompt,panelOpen,talkOpen}){
  const fixed=useFixedWorkers();
  const L=useMemo(()=>worldLayout(model,Date.now(),fixed),[model,fixed]);
  useLayoutEffect(()=>rememberWorkers(L.districts,fixed),[L,fixed]);
  const lookKey=useMemo(()=>(model?.sessions||[]).map(s=>s.key).join(),[model?.sessions]);
  // 부서마다 서 있는 순서(옆 사람)를 보고 뒷모습이 겹치는 이웃만 망토·옷 색을 바꾼다
  const rows=useMemo(()=>Object.values(L.districts).map(d=>d.workers.map(w=>w.s.key)),[L]);
  const rowKey=rows.map(r=>r.join()).join('|');
  useMemo(()=>{LOOKS=separateNeighbors(assignLooks((model?.sessions||[]).map(s=>s.key)),rows);},[lookKey,rowKey]);
  const ctl=useLeaderControl();
  const actOf=useMemo(()=>{
    const looks={};
    for(const session of model.sessions||[]){
      if(session.unconnected){looks[session.key]=UNCONNECTED_LOOK;continue;}
      try{
        const look=lookActivity(activityFor(session));
        if(look)looks[session.key]=look;
      }catch{}
    }
    return looks;
  },[model]);
  const [nearId,setNearId]=useState(null);
  const {camera}=useThree();
  useLayoutEffect(()=>{ctl.current.frozen=!!talkOpen||!!boardOpen;},[talkOpen,boardOpen]);

  // ── 가까운 대상(E) ──
  const P=PLAZA;
  const [skyOk,setSkyOk]=useState(false);
  const targets=useMemo(()=>[
    {id:'castle',label:`👑 대표실 · 내 차례${turnCount?` ${turnCount}`:''}`,pos:P.castle,r:5,act:onOpenHuman},
    ...visitors.guests.map(guest=>({
      id:guest.person.key,label:`${guest.person.name} · ${guest.look.label} · 내 차례 열기`,pos:guest.pos,r:1.3,act:onOpenHuman,
    })),
    ...Object.values(L.districts).flatMap(district=>district.workers.map(worker=>{
      const job=jobOf(worker.s);
      const doing=actOf[worker.s.key]?.label||(worker.s.zone==='work'?'일하는 중':'쉬는 중');
      return {
        id:'w:'+worker.s.key,pos:worker.pos,r:1.3,
        label:`💬 ${job?`[${job}] `:''}${plainName(worker.s.name).slice(0,16)} · ${doing} · 말 걸기`,
        act:()=>{
          const control=ctl.current;
          control.heading=Math.atan2(worker.pos[0]-control.pos.x,worker.pos[2]-control.pos.z);
          onOpenSession?.(worker.s.key);
        },
      };
    })),
  ],[L,turnCount,actOf,visitors]);
  const near=useRef(null);
  useFrame(()=>{
    const c=ctl.current;camera.getWorldDirection(tmp2);c.camYaw=Math.atan2(-tmp2.x,-tmp2.z);
    let best=null,bd=1e9;
    for(const t of targets){const tp=t.pos;const d=Math.hypot(tp[0]-c.pos.x,tp[2]-c.pos.z);if(d<t.r+0.6&&d<bd){bd=d;best=t;}}
    if((best?.id||null)!==(near.current?.id||null)){near.current=best;onPrompt?.(best?best.label:null);setNearId(best?.id||null);}
  });
  useEffect(()=>{
    const handleKeyDown=event=>{
      if(/INPUT|TEXTAREA|SELECT/.test(event.target?.tagName||'')||windowInFront())return;
      if(event.key==='Enter'&&event.target?.closest?.('button,a,summary,[role="button"]'))return;
      if((event.code==='KeyE'||event.key==='Enter')&&!event.isComposing&&near.current&&!panelOpen){
        event.preventDefault();
        near.current.act();
      }
    };
    window.addEventListener('keydown',handleKeyDown);return ()=>window.removeEventListener('keydown',handleKeyDown);
  },[panelOpen]);
  const go=useCallback((pos,act,stopAt)=>{ctl.current.walkTo(pos,()=>{if(act){const c=ctl.current;c.heading=Math.atan2(pos[0]-c.pos.x,pos[2]-c.pos.z);act();}},stopAt);},[]);
  useEffect(()=>{const f=e=>{const key=e.detail?.key;if(!key)return;
    const w=Object.values(L.districts).flatMap(d=>d.workers).find(x=>x.s.key===key);
    if(w)return go(w.pos,null,1.6);
    const s=model.sessions.find(x=>x.key===key);go(front(DIST[s?.team]?s.team:'misc',4.2),null,1.6);};
    window.addEventListener('sigren:goto',f);return ()=>window.removeEventListener('sigren:goto',f);},[L,model.sessions,go]);

  return (<>
    <SkyPhoto onReady={setSkyOk}/>
    {!skyOk&&<ScenePart pos={P.start}><Sky distance={4500} sunPosition={[40,22,30]} turbidity={6} rayleigh={1.4} mieCoefficient={0.004}/></ScenePart>}
    <fog attach="fog" args={['#bcd3e6',70,150]}/>
    <hemisphereLight args={['#dfeeff','#4a6b3a',skyOk?0.5:0.9]}/>
    <directionalLight position={[40,50,30]} intensity={2.4} color="#fff1d6" castShadow shadow-mapSize={[2048,2048]} shadow-camera-left={-60} shadow-camera-right={60} shadow-camera-top={45} shadow-camera-bottom={-45} shadow-bias={-0.0004}/>
    <ScenePart pos={P.start}><Rig mobile={mobile} ctl={ctl} talkOpen={talkOpen}/></ScenePart>
    <Html position={[0,-50,0]} style={{display:'none'}}><span/></Html>
    <ScenePart pos={P.start}><HexGround x0={-58} x1={58} z0={-42} z1={40} water={isWater}/></ScenePart>
    <mesh rotation-x={-Math.PI/2} position={[0,0.02,0]} onClick={e=>{if(e.delta>6)return;e.stopPropagation();ctl.current.walkTo([e.point.x,0,e.point.z],null,0.3);}} visible={false}><planeGeometry args={[130,100]}/><meshBasicMaterial/></mesh>
    <ScenePart pos={P.start}><Roads/></ScenePart>
    <ScenePart pos={P.well}><Scenery/></ScenePart>
    <EdgeFitter/>
    <ScenePart pos={P.castle}><Plaza turnCount={turnCount} onCastle={()=>go(P.castle,onOpenHuman,5)}/></ScenePart>
    {Object.entries(DIST).filter(([id])=>isShownDistrict(id,L.districts[id].workers)).map(([id,d])=>{const st=L.districts[id];return (<group key={id}>
      <ScenePart pos={d.pos}><Building id={id} d={d} count={st.count} working={st.working} stuck={st.stuck}/></ScenePart>
      {!d.site&&<ScenePart pos={d.pos}><DistrictYard id={id} color={TEAMS.find(t=>t.id===id)?.color||'#9aa'}/></ScenePart>}
      {compactTags(st.workers.map(worker=>{
        const act=actOf[worker.s.key]||null;
        const selected=nearId==='w:'+worker.s.key;
        return {...worker,act,selected,rank:tagRank(act,{selected,unread:!!worker.s.unread})};
      })).map(worker=><ScenePart key={worker.s.key} pos={worker.pos}>
        <Worker dept={id} s={worker.s} pos={worker.pos} face={worker.face} act={worker.act} compact={worker.compact} selected={worker.selected}
          onClick={()=>go(worker.pos,()=>onOpenSession(worker.s.key),1.6)}/>
      </ScenePart>)}
      {st.more>0&&<Label pos={[...front(id,7.6).slice(0,1),1.2,front(id,7.6)[2]]}>+{st.more}명</Label>}
    </group>);})}
    <PlazaGuests visitors={visitors} nearId={nearId} onOpen={onOpenHuman}/>
    {isShownDistrict('sigren',L.districts.sigren.workers)&&<ScenePart pos={DIST.sigren.pos}><SigrenYard pos={DIST.sigren.pos}/></ScenePart>}
    <ScenePart pos={P.meet}><PlazaTable/></ScenePart>
    <ScenePart pos={P.start}><Leader ctl={ctl}/></ScenePart>
    <ScenePart pos={P.start}><EffectComposer multisampling={4}>
      <Bloom luminanceThreshold={0.85} intensity={0.6} mipmapBlur/>
      <Vignette offset={0.25} darkness={0.55}/>
    </EffectComposer></ScenePart>
  </>);
}
const WorldScene=memo(WorldSceneInner);
export default WorldScene;
