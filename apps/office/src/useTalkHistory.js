import {useLayoutEffect,useReducer,useRef,useState} from 'react';
import {usePageVisible} from './live.js';
import {watchRecent,trackActivity} from './talk-refresh.js';

import {recentPage,olderPage} from './talk-pages.js';

// TalkKit은 세션 키마다 새로 열린다. 숨김·세션 전환 때 진행 중인 최신 조회를 폐기한다.
export function useTalkHistory(key,working){
  const visible=usePageVisible();
  const [history,setHistory]=useState(null);
  const [sent,afterSend]=useReducer(n=>n+1,0);
  const [generation,reloadLatest]=useReducer(n=>n+1,0);
  const [disconnected,setDisconnected]=useState(false);
  const activity=useRef({working,sent:0,until:0});
  const watcher=useRef(null);
  useLayoutEffect(()=>{
    trackActivity(activity.current,working,sent);
    watcher.current?.refresh();
  },[working,sent]);
  useLayoutEffect(()=>{
    if(!key||!visible)return;
    const poll=watchRecent(key,activity.current,data=>{
      setHistory(prev=>recentPage(prev,data));setDisconnected(false);
    },()=>setDisconnected(true));
    watcher.current=poll;
    window.addEventListener('online',poll.refresh);
    return ()=>{
      window.removeEventListener('online',poll.refresh);
      poll.stop();watcher.current=null;
    };
  },[key,visible,generation]);
  const pageRequest=useRef(null);
  const [pageState,setPageState]=useState('');
  useLayoutEffect(()=>()=>{pageRequest.current?.abort();pageRequest.current=null;},[key]);
  const earlier=async()=>{
    const cursor=history?.nextBefore;
    if(!cursor||pageRequest.current)return;
    const controller=new AbortController();pageRequest.current=controller;setPageState('loading');
    try{
      const query=new URLSearchParams({key,before:cursor});
      const res=await fetch('/api/session/recent?'+query,{headers:{'x-sigren-read':'session-recent'},cache:'no-store',
        signal:AbortSignal.any([controller.signal,AbortSignal.timeout(12000)])});
      const data=await res.json();
      if(controller.signal.aborted)return;
      if(res.status===400&&data?.error==='invalid_before'){
        // 기존 최신 조회도 취소해 만료된 커서가 늦게 복원되지 않도록 한다.
        setHistory(null);setPageState('');reloadLatest();
        return;
      }
      if(!res.ok||data.error||!Array.isArray(data.messages))throw Error();
      setHistory(prev=>olderPage(prev,data,cursor));setPageState('');
    }catch{if(!controller.signal.aborted)setPageState('error');}
    finally{if(pageRequest.current===controller)pageRequest.current=null;}
  };
  return [history,afterSend,earlier,pageState,disconnected];
}

// 긴 대화창은 바깥 본문이, 작은 창은 대화 목록 자체가 스크롤된다.
export function useTalkScroll(messages,count){
  const log=useRef(null);
  const position=useRef(null);
  useLayoutEffect(()=>{
    const list=log.current;
    if(!list)return;
    const scroller=list.closest('.la-body')||list;
    const remember=()=>{
      const bottom=scroller.scrollHeight-scroller.clientHeight-scroller.scrollTop;
      const edge=scroller.getBoundingClientRect().top;
      const anchors=[];
      if(bottom>32){
        // 다음 페이지가 남아 있어도 맨 위 버튼이 아니라 읽던 대화·보고를 고정한다.
        for(const node of list.children){
          if(!node.matches('.cb,.talk-result'))continue;
          const rect=node.getBoundingClientRect();
          if(rect.bottom>edge&&rect.top<edge+scroller.clientHeight)anchors.push([node,rect.top-edge]);
        }
      }
      position.current={follow:bottom<=32,anchors};
    };
    scroller.addEventListener('scroll',remember,{passive:true});
    const beforeLoad=e=>{if(e.target.closest('.talk-earlier'))remember();};
    list.addEventListener('click',beforeLoad,true);
    return ()=>{
      scroller.removeEventListener('scroll',remember);
      list.removeEventListener('click',beforeLoad,true);
    };
  },[]);
  useLayoutEffect(()=>{
    const list=log.current;
    if(!list)return;
    const scroller=list.closest('.la-body')||list;
    const old=position.current;
    if(!old||old.follow){
      scroller.scrollTop=scroller.scrollHeight;
    }else{
      const anchor=old.anchors.find(([node])=>list.contains(node));
      if(anchor)scroller.scrollTop+=anchor[0].getBoundingClientRect().top-scroller.getBoundingClientRect().top-anchor[1];
    }
  },[messages,count]);
  return log;
}
