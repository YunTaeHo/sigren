import {lookActivity} from './activity-look.js';
import {statusWords} from './my-turn-words.js';

const GUEST_LIMIT=6;
const FIRST=['waiting','busy','idle'];
const KIND={waiting:'decisionWait',busy:'work',idle:'idle'};
const SEATS=[16,19,22].flatMap(row=>[-4.6,0.4].map(column=>[column,0,row]));
export const GUEST_SIGN=[-2.1,0.4,24.6];

const rankOf=row=>FIRST.includes(row.status)?FIRST.indexOf(row.status):FIRST.length;

export function plazaGuests({data,failed}={}){
  const openClaude=data?.openClaude;
  if(!data&&!failed)return {isUnsure:false,guests:[],more:0};
  if(failed||openClaude?.state!=='ok')return {isUnsure:true,guests:[],more:0};
  const rows=[...openClaude.rows].sort((left,right)=>rankOf(left)-rankOf(right)||left.id.localeCompare(right.id));
  const guests=rows.slice(0,GUEST_LIMIT).map((row,index)=>({
    id:row.id,pos:SEATS[index],person:{key:`guest:${row.id}`,name:row.folder,zone:'guest'},
    look:lookActivity({kind:KIND[row.status]||'unknown',label:statusWords(row)}),
  }));
  return {isUnsure:false,guests,more:rows.length-guests.length};
}

export function guestSign({isUnsure,guests,more}){
  if(isUnsure)return '켜 둔 터미널 대화 · 확인 안 됨';
  if(more)return `손님 ${more}명 더 있어요`;
  return guests.length?'켜 둔 터미널 대화 손님':'';
}
