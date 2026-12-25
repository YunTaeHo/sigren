import {useCallback,useState} from 'react';
import {useVisibleInterval} from './live.js';

const READ_EVERY=5000;

export function useMyTurn(){
  const [turn,setTurn]=useState({data:null,failed:false});
  const reload=useCallback(async()=>{
    try{
      const response=await fetch('/api/my-turn',{headers:{'x-sigren-read':'my-turn'},cache:'no-store',signal:AbortSignal.timeout(15000)});
      if(!response.ok)throw new Error('load');
      const data=await response.json();
      setTurn({data,failed:false});
    }catch{
      setTurn(current=>({...current,failed:true}));
    }
  },[]);
  useVisibleInterval(reload,READ_EVERY);
  return {...turn,reload};
}
