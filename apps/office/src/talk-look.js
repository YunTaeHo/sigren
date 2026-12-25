import {useSyncExternalStore} from 'react';
import {saysNoAsk} from './no-ask.js';
export const LOOK_KEY='sigren-talk-look';
const subs=new Set();
let look;
export function talkLook(){
  if(look===undefined){try{look=localStorage.getItem(LOOK_KEY)==='detail'?'detail':'simple';}catch{look='simple';}}
  return look;
}
export function setTalkLook(next){
  look=next==='detail'?'detail':'simple';
  try{localStorage.setItem(LOOK_KEY,look);}catch{}
  for(const fn of subs)fn();
}
const subscribe=fn=>{subs.add(fn);return ()=>subs.delete(fn);};
export const useTalkLook=()=>useSyncExternalStore(subscribe,talkLook);

export function simpleTimeline(timeline){
  const mine=x=>x.t==='me'?x.m.source==='human'&&x.m.state!=='failed':x.t==='h'&&x.h.role==='user'&&x.h.source==='human';
  const last=Math.max(0,...timeline.filter(mine).map(x=>x.at||0));
  return timeline.filter(x=>x.t!=='r'||x.at>last&&x.r.ask?.trim()&&!saysNoAsk(x.r.ask));
}
