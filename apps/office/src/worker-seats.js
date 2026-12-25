import {useSyncExternalStore} from 'react';

const preference='sigren-fixed-workers';
const arrangement='sigren-worker-seats';
const listeners=new Set();
const capacity=7;

function read(name){
  try{return localStorage.getItem(name);}catch{return null;}
}

function save(name,value){
  try{localStorage.setItem(name,value);}catch{}
}

function initialSeats(){
  try{return JSON.parse(read(arrangement))??{};}catch{return {};}
}

let fixed=read(preference)!=='0';
let previous=initialSeats();
const subscribe=notify=>{
  listeners.add(notify);
  return ()=>listeners.delete(notify);
};

export const useFixedWorkers=()=>useSyncExternalStore(subscribe,()=>fixed);

export function setFixedWorkers(enabled){
  fixed=enabled;
  save(preference,enabled?'1':'0');
  for(const notify of listeners)notify();
}

export function placeWorkers(people,enabled,remembered){
  const seats=Array(capacity).fill(null);
  const saved=enabled&&Array.isArray(remembered)?remembered.slice(0,capacity):[];
  const newcomers=[];
  for(const person of people.slice(0,capacity)){
    const index=saved.indexOf(person.key);
    if(index<0||seats[index])newcomers.push(person);
    else seats[index]=person;
  }
  for(const person of newcomers){
    const empty=seats.findIndex((seat,index)=>!seat&&!saved[index]);
    seats[empty<0?seats.indexOf(null):empty]=person;
  }
  return seats;
}

export function workerSeats(team,people,enabled){
  return placeWorkers(people,enabled,previous[team]);
}

export function rememberWorkers(districts,enabled){
  const next={};
  for(const {id,workers} of Object.values(districts)){
    const saved=enabled&&Array.isArray(previous[id])?previous[id]:[];
    const keys=Array.from({length:capacity},(_,index)=>typeof saved[index]==='string'?saved[index]:null);
    for(const worker of workers)keys[worker.seat]=worker.s.key;
    next[id]=keys;
  }
  const encoded=JSON.stringify(next);
  if(encoded===JSON.stringify(previous))return;
  previous=next;
  save(arrangement,encoded);
}
