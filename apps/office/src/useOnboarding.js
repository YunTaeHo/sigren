import {useCallback,useEffect,useRef,useState} from 'react';
import {currentStep} from '../../../shared/game-rules/onboarding.js';
import {useVisibleInterval} from './live.js';
import {clearNotice} from './net.js';

const ANSWER_CHECK=3000;

async function request(path,body,action='onboarding'){
  const write=body?{method:'POST',headers:{'content-type':'application/json','x-sigren-action':action},body:JSON.stringify(body)}:{};
  try{
    const response=await fetch(path,{cache:'no-store',...write});
    const data=await response.json();
    return response.ok&&!data.error?data:{error:data.error||'failed'};
  }catch{
    return {error:'network'};
  }
}

const MAYBE_DONE=['timeout','network'];

export function useOnboarding({onOwner}){
  const [state,setState]=useState(null);
  const [tools,setTools]=useState(null);
  const [open,setOpen]=useState(false);
  const [busy,setBusy]=useState('');
  const [error,setError]=useState('');
  const [changing,setChanging]=useState(false);
  const shown=useRef(false);
  const load=useCallback(async()=>{
    const data=await request('/api/onboarding');
    if(data.error)return data;
    setState(data);
    setError(current=>current==='network'?'':current);
    if(!shown.current){
      shown.current=true;
      setOpen(!data.later&&!data.finished);
    }
    return data;
  },[]);
  useVisibleInterval(load,ANSWER_CHECK,!state);
  const step=changing?'tools':state?currentStep({named:state.named,ready:tools?.state==='ready',connected:state.connected,task:state.task}):'';
  const run=useCallback(async(name,work)=>{
    setBusy(name);setError('');
    const data=await work();
    const later=MAYBE_DONE.includes(data.error)?await load():null;
    const moved=name==='task'?later?.task:name==='connect'&&later?.connected;
    if(data.error&&!moved)setError(data.error);
    if(data.state)setState(data.state);
    setBusy('');
    return data;
  },[load]);
  const checkTools=useCallback(()=>run('tools',async()=>{
    const data=await request('/api/onboarding/tools');
    if(data.error)return data;
    setTools(data);
    return {};
  }),[run]);
  const wantsTools=open&&step==='tools'&&!tools;
  useEffect(()=>{if(wantsTools)void checkTools();},[wantsTools,checkTools]);
  const waitsForAnswer=step==='task'&&!state.task?.answer;
  useVisibleInterval(load,ANSWER_CHECK,open&&(waitsForAnswer||MAYBE_DONE.includes(error)));
  const progress=[step,Boolean(state?.task),Boolean(state?.task?.arrived),Boolean(state?.task?.answer)].join();
  useEffect(()=>{setError('');clearNotice();},[progress]);
  const mark=change=>run('mark',()=>request('/api/onboarding/mark',{change}));
  const saveName=name=>run('name',async()=>{
    const data=await request('/api/owner',{name,call:`${name}님`,configured:true},'owner');
    if(data.error)return data;
    onOwner(data.owner);
    return load();
  });
  const connect=()=>run('connect',async()=>{
    const data=await request('/api/personal/connect-head',{},'personal');
    if(data.error){
      const checked=await request('/api/onboarding/tools');
      if(!checked.error)setTools(checked);
      return data;
    }
    onOwner(data.owner);
    return load();
  });
  return {
    changing,keepConnection:()=>{setChanging(false);if(state?.finished)setOpen(false);},
    changeConnection:()=>{setTools(null);setError('');setChanging(true);setOpen(true);},
    state,tools,step,open:open||(state?.named===false),busy,error,checkTools,saveName,connect,
    choose:engine=>run('choose',async()=>{
      const chosen=await request('/api/onboarding/connection',{engine});
      if(chosen.error)return chosen;
      const checked=await request('/api/onboarding/tools');
      if(checked.error)return checked;
      setTools(checked);
      return load();
    }),
    startTask:id=>run('task',()=>request('/api/onboarding/task',{id})),
    confirmTask:()=>mark('confirm'),
    pause:()=>setOpen(false),
    later:()=>{setOpen(false);return mark('later');},
    finish:()=>{setOpen(false);return mark('finish');},
    reopen:async()=>{
      setTools(null);setError('');setOpen(true);
      const resumed=await request('/api/onboarding/mark',{change:'resume'});
      if(resumed.state)setState(resumed.state);
    },
  };
}
