import {useEffect,useState} from 'react';
import {hasPanelDrafts} from './right-panels.js';
import {netState} from './net.js';

const pollMilliseconds=30000;
const retryKey='sigren-office-reload';
const bundlePattern=/^\/office\/assets\/index-[\w-]+\.js$/;

function entry(root){
 const source=root.querySelector('script[type="module"][src]')?.getAttribute('src');
 return bundlePattern.test(source)?source:null;
}

function hasDraft(){
 if([...document.querySelectorAll("video")].some(video=>!video.paused))return true;
 if(hasPanelDrafts()||document.querySelector('.tr-quote'))return true;
 for(const field of document.querySelectorAll('textarea,input,[contenteditable="true"]')){
  if(field.isContentEditable&&field.textContent)return true;
  if(field.type==='file'&&field.files.length)return true;
  if(field.matches('input[type="hidden"],input[type="checkbox"],input[type="radio"],input[type="range"],input[type="color"]'))continue;
  if(field.value&&!field.readOnly&&!field.disabled)return true;
 }
 return false;
}

export default function OfficeUpdate(){
 const [available,setAvailable]=useState(false);
 useEffect(()=>{
  const current=entry(document);
  if(!current)return;
  let stopped=false;
  let checking=false;
  let composing=false;
  const start=()=>{composing=true;};
  const end=()=>{composing=false;};
  async function check(){
   if(stopped||checking||document.hidden||!navigator.onLine)return;
   checking=true;
   try{
    const response=await fetch('/office/',{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(6000)});
    if(!response.ok||!response.headers.get('content-type')?.includes('text/html'))return;
    const template=document.createElement('template');
    template.innerHTML=await response.text();
    const next=entry(template.content);
    if(stopped||!next||document.hidden)return;
    if(next===current){
     setAvailable(false);
     sessionStorage.removeItem(retryKey);
     return;
    }
    setAvailable(true);
    const network=netState();
    if(composing||hasDraft()||network.sending||network.last?.kind==='fail')return;
    if(sessionStorage.getItem(retryKey)===next)return;
    sessionStorage.setItem(retryKey,next);
    location.reload();
   }catch{
    return;
   }finally{
    checking=false;
   }
  }
  const interval=setInterval(check,pollMilliseconds);
  window.addEventListener('pageshow',check);
  document.addEventListener('visibilitychange',check);
  document.addEventListener('compositionstart',start,true);
  document.addEventListener('compositionend',end,true);
  check();
  return ()=>{
   stopped=true;
   clearInterval(interval);
   window.removeEventListener('pageshow',check);
   document.removeEventListener('visibilitychange',check);
   document.removeEventListener('compositionstart',start,true);
   document.removeEventListener('compositionend',end,true);
  };
 },[]);
 const style={position:'fixed',top:'max(8px, env(safe-area-inset-top))',left:'50%',transform:'translateX(-50%)',
  pointerEvents:'none',zIndex:99999,background:'#193946',color:'white',borderRadius:16,padding:'5px 12px',fontSize:13};
 return available?<div role="status" style={style}>새 화면이 있어요</div>:null;
}
