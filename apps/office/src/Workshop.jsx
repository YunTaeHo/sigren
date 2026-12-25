import {useMemo,useRef,createContext,useContext} from 'react';
import {useFrame} from '@react-three/fiber';
import * as THREE from 'three';
import {Prop} from './kit.jsx';
import {MODEL,preloadModel} from './model-loader.js';

const hash=s=>{let h=7;for(const ch of String(s))h=(h*131+ch.charCodeAt(0))>>>0;return h;};
const BODIES=['mage','barbarian','rogue','rogue_hooded'];
// 옷 색(텍스처에 곱해짐 → 너무 어둡지 않은 밝은 색)
const PALETTE=['#ffffff','#ffb4b4','#b4d2ff','#b9f0b4','#ffe39a','#e2b8ff','#9ff0ea','#ffc99a','#d6d6d6','#ff9fd0','#c8b48a','#a8b8ff'];
// 몸마다 쉬는 중 들 수 있는 원래 소품(원래 HIDE 목록에 있는 것)
const IDLE_PROPS={mage:[[],['Spellbook'],['1H_Wand'],['Spellbook_open']],barbarian:[[],['Mug'],['2H_Axe'],['1H_Axe_Offhand']],rogue:[[],['1H_Crossbow'],['Knife_Offhand'],['Throwable']],rogue_hooded:[[],['1H_Crossbow'],['Knife_Offhand'],['2H_Crossbow']]};
const HATS={mage:['Mage_Hat'],barbarian:['Barbarian_Hat'],rogue:[],rogue_hooded:[]};
const CAPES={mage:['Mage_Cape'],barbarian:['Barbarian_Cape'],rogue:['Rogue_Cape'],rogue_hooded:['Rogue_Cape']};

// 이미 쓰인 조합과 겹치지 않게: 키 목록 전체를 보고 차례로 배정(같은 목록이면 같은 결과)
export function assignLooks(keys){
  const used=new Set(),out={};
  for(const k of [...keys].sort()){
    let h=hash(k),look=null;
    for(let i=0;i<60&&!look;i++,h=hash(h+':'+i)){
      const body=BODIES[h%BODIES.length],color=PALETTE[(h>>>3)%PALETTE.length],prop=(h>>>7)%4,hat=((h>>>9)&1)===1,cape=((h>>>10)&1)===0;
      const id=`${body}|${color}|${prop}|${hat}|${cape}`;
      if(used.has(id))continue;used.add(id);look={body,color,prop,hat,cape};
    }
    out[k]=look||{body:BODIES[0],color:PALETTE[0],prop:0,hat:true,cape:true};
  }
  return out;
}
const BACK_ORDER=['mage','barbarian','rogue_hooded','rogue'];
export function separateNeighbors(looks,rows){
  const out={...looks};
  for(const row of rows){
    for(let i=1;i<row.length;i++){
      const a=out[row[i-1]],b=out[row[i]];if(!a||!b||a.body!==b.body)continue;
      const next=out[row[i+1]]?.body;
      const body=BACK_ORDER.find(x=>x!==a.body&&x!==next)||b.body;
      out[row[i]]={...b,body,hat:true,cape:true};
    }
  }
  return out;
}
export function lookParts(look,working){
  const {body,prop,hat,cape}=look;
  const hide=[...(hat?[]:HATS[body]),...(cape?[]:CAPES[body])];
  const show=working?[]:(IDLE_PROPS[body]?.[prop]||[]);
  return {hide,show};
}

// ── 손 도구(원래 키 h 기준 크기) ──
const M=c=>new THREE.MeshStandardMaterial({color:c,roughness:0.7,metalness:c==='#8a8f98'?0.6:0.1});
function hammer(h){const g=new THREE.Group();const a=new THREE.Mesh(new THREE.CylinderGeometry(0.012*h,0.012*h,0.2*h,6),M('#7a5230'));a.position.y=0.06*h;const b=new THREE.Mesh(new THREE.BoxGeometry(0.09*h,0.05*h,0.05*h),M('#8a8f98'));b.position.y=0.16*h;g.add(a,b);return g;}
function ladle(h){const g=new THREE.Group();const a=new THREE.Mesh(new THREE.CylinderGeometry(0.008*h,0.008*h,0.24*h,6),M('#c9a46a'));a.position.y=0.08*h;const b=new THREE.Mesh(new THREE.SphereGeometry(0.03*h,8,6,0,Math.PI*2,Math.PI/2,Math.PI/2),M('#c9a46a'));b.position.y=0.2*h;b.rotation.x=Math.PI;g.add(a,b);return g;}
function torch(h){const g=new THREE.Group();const a=new THREE.Mesh(new THREE.CylinderGeometry(0.01*h,0.012*h,0.16*h,6),M('#6b4426'));a.position.y=0.05*h;const f=new THREE.Mesh(new THREE.ConeGeometry(0.025*h,0.06*h,6),new THREE.MeshBasicMaterial({color:'#ffb347'}));f.position.y=0.16*h;g.add(a,f);return g;}
function quill(h){const g=new THREE.Group();const a=new THREE.Mesh(new THREE.ConeGeometry(0.02*h,0.18*h,4),M('#f4efe2'));a.position.y=0.08*h;g.add(a);return g;}
function sword(h){const g=new THREE.Group();const a=new THREE.Mesh(new THREE.BoxGeometry(0.02*h,0.26*h,0.008*h),M('#8a8f98'));a.position.y=0.17*h;const c=new THREE.Mesh(new THREE.BoxGeometry(0.08*h,0.015*h,0.02*h),M('#c9a46a'));c.position.y=0.04*h;g.add(a,c);return g;}
function coin(h){const g=new THREE.Group();const a=new THREE.Mesh(new THREE.CylinderGeometry(0.03*h,0.03*h,0.008*h,12),M('#f2c94c'));a.rotation.x=Math.PI/2;a.position.y=0.03*h;g.add(a);return g;}
function axe(h){const g=new THREE.Group();const a=new THREE.Mesh(new THREE.CylinderGeometry(0.012*h,0.012*h,0.26*h,6),M('#7a5230'));a.position.y=0.08*h;const b=new THREE.Mesh(new THREE.BoxGeometry(0.02*h,0.07*h,0.08*h),M('#8a8f98'));b.position.set(0,0.19*h,0.035*h);g.add(a,b);return g;}
const TOOLS={hammer,ladle,torch,quill,sword,coin,axe};

// ── 부서별 공방 일 ──
// anim: 반복 동작, speed: 동작 빠르기, tool: 손 도구, station: 앞에 놓는 작업대, emoji: 이름표 앞 표시
export const JOBS={
  dev:     {emoji:'🔨',ko:'대장간',anim:'Hammering',speed:1,toolModel:'t_hammer',station:'anvil'},
  qa:      {emoji:'💥',ko:'대포',anim:'Working_B',speed:0.9,toolModel:'t_torch',station:'cannon'},
  cs:      {emoji:'🍲',ko:'요리',anim:'Working_A',speed:0.9,tool:'ladle',station:'pot'},
  research:{emoji:'🔍',ko:'연구',anim:'Working_C',speed:0.8,toolModel:'t_magnifying_glass',station:'study'},
  plan:    {emoji:'📐',ko:'설계',anim:'Working_C',speed:0.8,toolModel:'t_pencil_A_long',station:'desk'},
  staff:   {emoji:'📜',ko:'문서',anim:'Working_C',speed:0.8,toolModel:'t_pencil_A_long',station:'desk'},
  safety:  {emoji:'⚔',ko:'훈련',anim:'1H_Melee_Attack_Chop',speed:1,tool:'sword',station:'dummy'},
  review:  {emoji:'🎯',ko:'과녁',anim:'Spellcast_Shoot',speed:0.7,tool:null,station:'target',show:{rogue:['1H_Crossbow'],rogue_hooded:['1H_Crossbow'],mage:['1H_Wand'],barbarian:['1H_Axe_Offhand']}},
  pay:     {emoji:'💰',ko:'동전 세기',anim:'Working_A',speed:0.8,tool:'coin',station:'coins'},
  misc:    {emoji:'🪓',ko:'장작',anim:'Chopping',speed:1,toolModel:'t_axe',station:'log'},
};
// 같은 부서라도 사람마다 조금씩 다른 일(장작 패기·톱질·곡괭이·삽질 중 하나 등)
const VARIANTS={misc:[{},{emoji:'🪚',ko:'톱질',anim:'Sawing',toolModel:'t_saw'},{emoji:'⛏',ko:'채굴',anim:'Pickaxing',toolModel:'t_pickaxe',station:'rock'},{emoji:'🌱',ko:'삽질',anim:'Digging',toolModel:'t_shovel',station:'dirt'}],
  dev:[{},{emoji:'⚙',ko:'숫돌',anim:'Working_A',toolModel:'t_tongs',station:'grind'}]};
export const SIGREN_JOBS={
  pm: {emoji:'📋',ko:'기획',anim:'Working_C',speed:0.8,toolModel:'t_pencil_A_long',station:'plan_desk'},
  ux: {emoji:'📐',ko:'화면 설계',anim:'Working_C',speed:0.8,toolModel:'t_drafting_compass',station:'draft'},
  art:{emoji:'🗿',ko:'조각',anim:'Hammering',speed:0.9,toolModel:'t_mallet',station:'sculpt'},
  dev:{emoji:'💻',ko:'코딩',anim:'Working_A',speed:1,station:'computer'},
};
export function sigrenRole(s,key){
  const t=`${s?.workspace||''} ${s?.name||''}`;const m=/sigren-(pm|dev|ux|art)\b/.exec(t);if(m)return m[1];
  const k=s?.key||key;
  if(/디자이너|모델러/.test(t))return 'art';if(/UI\/UX|화면 설계/.test(t))return 'ux';if(/개발/.test(t))return 'dev';if(/PM|기획/.test(t))return 'pm';
  return ['pm','ux','art','dev'][hash(k)%4];
}
export function jobFor(dept,key,s){if(dept==='sigren')return SIGREN_JOBS[sigrenRole(s,key)];const base=JOBS[dept]||JOBS.misc;const v=VARIANTS[dept];if(!v)return base;let h=7;for(const ch of String(key))h=(h*131+ch.charCodeAt(0))>>>0;return {...base,...v[h%v.length]};}
export const toolOf=name=>name?TOOLS[name]:null;

// ── 작업대 + 움직이는 효과 ──
const mat=(c,e)=>e?new THREE.MeshBasicMaterial({color:c,transparent:true}):M(c);
export const HIT_ANIMS=new Set(['Hammering','Chopping','Pickaxing','Digging','1H_Melee_Attack_Chop']);
const HitCtx=createContext(null);
function Sparks({color='#ffb347',count=7,period=1.1,phase=0.45,spread=0.35,y=0.55}){
  const g=useRef();const seeds=useMemo(()=>[...Array(count)].map((_,i)=>[Math.sin(i*12.9)*spread,Math.cos(i*7.3)*spread,0.6+((i*37)%10)/12]),[count,spread]);
  const hit=useContext(HitCtx);
  useFrame(({clock})=>{const now=clock.elapsedTime;const synced=hit&&now-hit.t<4;const t=synced?(now-hit.t)/period:((now/period)+1-phase)%1;g.current?.children.forEach((m,i)=>{const [dx,dz,v]=seeds[i];const k=t/0.35;m.visible=t>=0&&t<0.35;m.position.set(dx*k,y+v*k*0.5-k*k*0.3,dz*k);});});
  return <group ref={g}>{seeds.map((_,i)=><mesh key={i}><boxGeometry args={[0.04,0.04,0.04]}/><meshBasicMaterial color={color}/></mesh>)}</group>;
}
function Puffs({color='#ffffff',period=1.6,y=0.6,rise=0.8,size=0.12,n=3}){
  const g=useRef();
  useFrame(({clock})=>{g.current?.children.forEach((m,i)=>{const t=((clock.elapsedTime/period)+i/n)%1;m.position.set(Math.sin(i*2.1)*0.06,y+t*rise,Math.cos(i*1.7)*0.06);m.scale.setScalar(size*(0.6+t));m.material.opacity=0.7*(1-t);});});
  return <group ref={g}>{[...Array(n)].map((_,i)=><mesh key={i}><sphereGeometry args={[1,8,6]}/><meshBasicMaterial color={color} transparent depthWrite={false}/></mesh>)}</group>;
}
function Cannon(){
  const ball=useRef(),flash=useRef(),smoke=useRef();const P=3.2;
  useFrame(({clock})=>{const t=(clock.elapsedTime%P)/P;
    const fire=t>0.55;const k=(t-0.55)/0.45;
    if(ball.current){ball.current.visible=fire;ball.current.position.set(0,0.42+k*2.2-k*k*2.4,0.5+k*5);}
    if(flash.current){flash.current.visible=t>0.55&&t<0.62;}
    if(smoke.current){smoke.current.visible=fire;smoke.current.scale.setScalar(0.12+k*0.5);smoke.current.material.opacity=0.6*(1-k);}
  });
  return <group>
    <Prop name="p_cannon" fit={0.9} rotation={0}/>
    <mesh visible={false} position={[0,0.38,0.1]} rotation-x={-Math.PI/2+0.35} castShadow><cylinderGeometry args={[0.13,0.17,0.8,12]}/><meshStandardMaterial color="#3d3f45" metalness={0.5} roughness={0.5}/></mesh>
    {[].map(x=><mesh key={x} position={[x,0.17,-0.05]} rotation-z={Math.PI/2}><cylinderGeometry args={[0.17,0.17,0.06,12]}/><meshStandardMaterial color="#6b4426"/></mesh>)}
    <mesh visible={false} position={[0,0.2,-0.05]}><boxGeometry args={[0.36,0.12,0.5]}/><meshStandardMaterial color="#7a5230"/></mesh>
    <mesh ref={ball}><sphereGeometry args={[0.08,10,8]}/><meshStandardMaterial color="#222"/></mesh>
    <mesh ref={flash} position={[0,0.55,0.5]}><sphereGeometry args={[0.18,10,8]}/><meshBasicMaterial color="#ffd166"/></mesh>
    <mesh ref={smoke} position={[0,0.6,0.55]}><sphereGeometry args={[1,10,8]}/><meshBasicMaterial color="#e8e8e8" transparent depthWrite={false}/></mesh>
  </group>;
}
function Orb(){const o=useRef();useFrame(({clock})=>{if(!o.current)return;const t=clock.elapsedTime;o.current.position.y=0.95+Math.sin(t*2)*0.06;o.current.rotation.y=t;o.current.material.color.setHSL((t*0.08)%1,0.7,0.65);});
  return <group><mesh position={[0,0.35,0]}><cylinderGeometry args={[0.12,0.18,0.7,8]}/><meshStandardMaterial color="#6b6f80"/></mesh><mesh ref={o}><icosahedronGeometry args={[0.16,1]}/><meshBasicMaterial color="#9fd3ff"/></mesh><group position={[0,0.4,0]}><Sparks color="#c9a7ff" period={1.4} spread={0.25} y={0.6}/></group></group>;}
const TGT=[1.1,0,0.15],SHOOTER=[0,0.9,-0.6],TGT_ROT=Math.atan2(-TGT[0],-0.75-TGT[2]);
function Target({bolt}){const b=useRef();useFrame(({clock})=>{if(!b.current)return;const t=(clock.elapsedTime%1.4)/1.4;b.current.visible=t>0.45&&t<0.8;const k=Math.min(1,(t-0.45)/0.35);b.current.position.set(SHOOTER[0]+(TGT[0]-SHOOTER[0])*k,SHOOTER[1]+(0.85-SHOOTER[1])*k,SHOOTER[2]+(TGT[2]-SHOOTER[2])*k);});
  return <group><group position={TGT} rotation-y={TGT_ROT}><mesh position={[0,0.5,0]}><cylinderGeometry args={[0.03,0.03,1,6]}/><meshStandardMaterial color="#6b4426"/></mesh>{[0.3,0.2,0.1].map((r,i)=><mesh key={r} position={[0,0.85,0.02+i*0.005]}><circleGeometry args={[r,20]}/><meshStandardMaterial color={i%2?'#fff':'#d9483b'} side={THREE.DoubleSide}/></mesh>)}</group>
    {bolt&&<group ref={b} rotation-y={Math.atan2(TGT[0]-SHOOTER[0],TGT[2]-SHOOTER[2])}><mesh rotation-x={Math.PI/2}><cylinderGeometry args={[0.01,0.01,0.25,4]}/><meshStandardMaterial color="#5a3b20"/></mesh></group>}</group>;}
function Station({kind}){
  switch(kind){
    case 'anvil':return <group><Prop name="t_anvil" height={0.55}/><mesh position={[0.02,0.56,0]}><boxGeometry args={[0.18,0.03,0.07]}/><meshBasicMaterial color="#ff7a2f"/></mesh><Prop name="p_barrel" height={0.5} position={[0.55,0,-0.2]}/><Sparks period={1.05} phase={0.42} y={0.58}/></group>;
    case 'anvil_old':return <group><mesh position={[0,0.18,0]} castShadow><boxGeometry args={[0.22,0.36,0.22]}/><meshStandardMaterial color="#5a4a3a"/></mesh><mesh position={[0,0.42,0]} castShadow><boxGeometry args={[0.46,0.14,0.22]}/><meshStandardMaterial color="#3d3f45" metalness={0.6} roughness={0.4}/></mesh><mesh position={[0.05,0.51,0]}><boxGeometry args={[0.2,0.04,0.08]}/><meshBasicMaterial color="#ff7a2f"/></mesh><Sparks period={1/0.9*1.05} phase={0.42} y={0.52}/></group>;
    case 'cannon':return <Cannon/>;
    case 'grind':return <group><Prop name="t_grindstone" height={0.7}/><Sparks period={0.6} y={0.55} spread={0.25}/></group>;
    case 'rock':return <group><mesh position={[0,0.22,0]} castShadow><dodecahedronGeometry args={[0.32,0]}/><meshStandardMaterial color="#8a8f98" flatShading/></mesh><Sparks color="#cfd6e0" period={1.05} phase={0.42} y={0.4} spread={0.3}/></group>;
    case 'dirt':return <group><mesh position={[0,0.06,0]}><sphereGeometry args={[0.3,10,6,0,Math.PI*2,0,Math.PI/2]}/><meshStandardMaterial color="#7a5230" flatShading/></mesh><Sparks color="#7a5230" period={1.05} phase={0.45} y={0.2} spread={0.3}/></group>;
    case 'study':return <group><mesh position={[0,0.36,0]} castShadow><boxGeometry args={[0.6,0.06,0.36]}/><meshStandardMaterial color="#8a5a32"/></mesh><mesh position={[0,0.17,0]}><boxGeometry args={[0.1,0.34,0.1]}/><meshStandardMaterial color="#6b4426"/></mesh><Prop name="t_journal_open" fit={0.32} position={[-0.08,0.39,0]}/><Prop name="t_map" fit={0.22} position={[0.2,0.39,0.05]}/><Prop name="t_lantern" height={0.25} position={[0.24,0.39,-0.1]}/></group>;
    case 'pot':return <group><Prop name="r_stove_single" height={0.55}/><Prop name="r_pot_A_stew" height={0.25} position={[0,0.55,0]}/><Prop name="r_crate_carrots" height={0.3} position={[0.55,0,-0.15]}/><Puffs y={0.85}/></group>;
    case 'pot_old':return <group><mesh position={[0,0.32,0]} castShadow><cylinderGeometry args={[0.26,0.2,0.34,14]}/><meshStandardMaterial color="#2f2f33" metalness={0.4}/></mesh><mesh position={[0,0.48,0]} rotation-x={-Math.PI/2}><circleGeometry args={[0.24,16]}/><meshBasicMaterial color="#e3a04f"/></mesh>{[0,1,2].map(i=><mesh key={i} position={[Math.cos(i*2.1)*0.12,0.07,Math.sin(i*2.1)*0.12]}><coneGeometry args={[0.07,0.16,5]}/><meshBasicMaterial color={i%2?'#ffb347':'#ff6b2f'}/></mesh>)}<Puffs y={0.55}/></group>;
    case 'orb':return <Orb/>;
    case 'desk':return <group><mesh position={[0,0.36,0]} castShadow><boxGeometry args={[0.6,0.06,0.36]}/><meshStandardMaterial color="#8a5a32"/></mesh>{[[-0.25,-0.14],[0.25,-0.14],[-0.25,0.14],[0.25,0.14]].map(([x,z])=><mesh key={x+':'+z} position={[x,0.17,z]}><boxGeometry args={[0.04,0.34,0.04]}/><meshStandardMaterial color="#6b4426"/></mesh>)}<Prop name="t_blueprint" fit={0.4} position={[0,0.39,0]}/></group>;
    case 'desk_old':return <group><mesh position={[0,0.36,0]} castShadow><boxGeometry args={[0.6,0.06,0.36]}/><meshStandardMaterial color="#8a5a32"/></mesh>{[[-0.25,-0.14],[0.25,-0.14],[-0.25,0.14],[0.25,0.14]].map(([x,z])=><mesh key={x+':'+z} position={[x,0.17,z]}><boxGeometry args={[0.04,0.34,0.04]}/><meshStandardMaterial color="#6b4426"/></mesh>)}<mesh position={[0,0.4,0]} rotation-x={-Math.PI/2}><planeGeometry args={[0.36,0.24]}/><meshStandardMaterial color="#f4ead2"/></mesh><mesh position={[0.22,0.44,0.08]}><cylinderGeometry args={[0.03,0.03,0.07,8]}/><meshStandardMaterial color="#222"/></mesh></group>;
    case 'dummy':return <group position={[0,0,0.2]}><mesh position={[0,0.5,0]}><cylinderGeometry args={[0.03,0.03,1,6]}/><meshStandardMaterial color="#6b4426"/></mesh><mesh position={[0,0.75,0]} castShadow><cylinderGeometry args={[0.14,0.12,0.4,10]}/><meshStandardMaterial color="#c9a46a"/></mesh><mesh position={[0,1.03,0]}><sphereGeometry args={[0.11,10,8]}/><meshStandardMaterial color="#c9a46a"/></mesh><mesh position={[0,0.82,0]} rotation-z={Math.PI/2}><cylinderGeometry args={[0.025,0.025,0.55,6]}/><meshStandardMaterial color="#6b4426"/></mesh><Sparks color="#fff3c4" period={1/1*1.05} phase={0.4} y={0.8} spread={0.2}/></group>;
    case 'target':return <Target bolt/>;
    case 'coins':return <group><mesh position={[0,0.3,0]} castShadow><boxGeometry args={[0.5,0.05,0.34]}/><meshStandardMaterial color="#8a5a32"/></mesh><mesh position={[0,0.14,0]}><boxGeometry args={[0.08,0.28,0.08]}/><meshStandardMaterial color="#6b4426"/></mesh>{[[-0.12,0,5],[0,0.05,8],[0.13,-0.04,3]].map(([x,z,n])=>[...Array(n)].map((_,i)=><mesh key={x+':'+i} position={[x,0.335+i*0.016,z]}><cylinderGeometry args={[0.045,0.045,0.014,12]}/><meshStandardMaterial color="#f2c94c" metalness={0.5} roughness={0.35}/></mesh>))}<Sparks color="#ffe066" count={4} period={1.7} y={0.45} spread={0.15}/></group>;
    case 'log':return <group><mesh position={[0,0.15,0]} castShadow><cylinderGeometry args={[0.2,0.22,0.3,10]}/><meshStandardMaterial color="#8a5a32"/></mesh><mesh position={[0,0.31,0]} rotation-x={-Math.PI/2}><circleGeometry args={[0.2,12]}/><meshStandardMaterial color="#d9b382"/></mesh><mesh position={[0,0.42,0]}><cylinderGeometry args={[0.07,0.07,0.22,8]}/><meshStandardMaterial color="#b88a5a"/></mesh><Sparks color="#d9b382" period={1/0.8*1.05} phase={0.42} y={0.45} spread={0.3}/></group>;
    case 'plan_desk':return <group><Table/><Prop name="t_journal_open" fit={0.4} position={[-0.1,0.55,0.02]}/><Prop name="t_map_rolled" fit={0.34} position={[0.2,0.55,-0.08]} rotation={0.4}/><Prop name="k_books" fit={0.22} position={[0.22,0.55,0.1]}/></group>;
    case 'draft':return <group><Table/><Prop name="t_blueprint_stacked" fit={0.56} position={[-0.04,0.55,0]}/><Prop name="k_lamp_table" height={0.26} position={[0.25,0.55,0.1]}/></group>;
    case 'sculpt':return <group><Prop name="k_log" fit={0.6}/><Prop name="rock" fit={0.6} position={[0,0.28,0]} rotation={0.6}/><Prop name="t_chisel" height={0.05} position={[0.4,0,-0.1]} rotation={1.2}/><Sparks color="#d9d4c7" period={1.05/0.9} phase={0.42} y={0.62} spread={0.25}/></group>;
    case 'computer':return <group><Table/><Prop name="k_screen" height={0.4} position={[0,0.55,0.08]} rotation={Math.PI}/><Prop name="k_keyboard" fit={0.3} position={[0,0.55,-0.1]} rotation={Math.PI}/><Glow/></group>;
    default:return null;
  }
}
// 마을 책상과 같은 나무 탁자(윗면 높이 0.55)
function Table(){return <group><mesh position={[0,0.52,0]} castShadow><boxGeometry args={[0.8,0.06,0.46]}/><meshStandardMaterial color="#8a5a32"/></mesh>{[[-0.34,-0.18],[0.34,-0.18],[-0.34,0.18],[0.34,0.18]].map(([x,z])=><mesh key={x+':'+z} position={[x,0.25,z]}><boxGeometry args={[0.05,0.5,0.05]}/><meshStandardMaterial color="#6b4426"/></mesh>)}</group>;}
// 코딩 책상 화면 빛(천천히 밝아졌다 어두워짐)
function Glow(){const m=useRef();useFrame(({clock})=>{if(m.current)m.current.material.opacity=0.35+0.25*Math.sin(clock.elapsedTime*3);});
  return <mesh ref={m} position={[0,0.76,0.05]}><planeGeometry args={[0.26,0.16]}/><meshBasicMaterial color="#7fd4ff" transparent depthWrite={false} side={THREE.DoubleSide}/></mesh>;}

const YARD=[
  ['k_planks',{fit:1.7},-7.2,1.4,0.3],['k_wood',{fit:1.4},-7.6,-1,1.2],['k_log',{fit:2},-6.3,-3.2,0.5],['crate',{fit:0.7},-6.2,3.4,0.2],['barrel',{fit:0.6},-6.9,4.4,0],
  ['k_workbench',{fit:1.7},-8.2,6.6,0.3],['k_box_open',{fit:0.8},-9.2,4.2,0.5],['t_rope',{fit:0.45},-8.4,3.6,0],['k_stone',{fit:0.9},-9.4,2.2,0.9],
  ['k_signpost',{height:2},2.4,8.8,0],['k_bench',{fit:1.8},-3.6,8.6,0],
];
export const YARD_MODELS=[...new Set([...YARD.map(r=>r[0]),'rock','k_books','k_lamp_table','k_screen','k_keyboard','t_journal_open','t_map_rolled','t_blueprint_stacked','t_drafting_compass','t_chisel','t_mallet'])];
for(const name of YARD_MODELS)preloadModel(MODEL(name));
export function SigrenYard({pos}){
  const l=Math.hypot(pos[0],pos[2])||1;const ux=-pos[0]/l,uz=-pos[2]/l,nx=-pos[2]/l,nz=pos[0]/l;const rot=Math.atan2(-pos[0],-pos[2]);
  return <group>{YARD.map(([name,size,a,b,r],i)=><Prop key={i} name={name} {...size} position={[pos[0]+nx*a+ux*b,0,pos[2]+nz*a+uz*b]} rotation={rot+r}/>)}</group>;
}
// 일꾼 앞(바라보는 쪽) 작업대
export function WorkStation({kind,hit}){return <HitCtx.Provider value={hit||null}><group position={[0,0,0.75]}><Station kind={kind}/></group></HitCtx.Provider>;}
