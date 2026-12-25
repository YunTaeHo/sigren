export const REST_BASES=['Sit_Floor_Idle','Idle','Idle_B','Sit_Floor_Idle'];
export const WAVE='Waving';
export const WAVE_EVERY=[18000,34000]; // 서 있는 사람만 가끔 한 번 손 흔들기(ms 간격 범위)
export const hash=s=>{let x=0;for(const c of String(s))x=(x*31+c.charCodeAt(0))|0;return Math.abs(x);};
export function restLook(look,key){
  if(!look||look.kind!=='idle')return null;
  const base=REST_BASES[hash(key)%REST_BASES.length];
  const standing=base!=='Sit_Floor_Idle';
  return {base,wave:standing&&hash(key+'~w')%2===0};
}
export const waveDelay=(key,n)=>WAVE_EVERY[0]+hash(`${key}#${n}`)%(WAVE_EVERY[1]-WAVE_EVERY[0]);
