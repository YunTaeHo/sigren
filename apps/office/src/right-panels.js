import {useLayoutEffect,useCallback,useSyncExternalStore} from 'react';

export const editing=e=>e.target?.isContentEditable||e.target?.closest?.('input,textarea,select,[role="textbox"]');
export const composing=e=>e.isComposing||e.keyCode===229;

export function usePanelEscape({settingsOpen,pick,tab,closeSettings,setPick,setTab}){
  useLayoutEffect(()=>{
    const onKey=event=>{
      if(event.defaultPrevented||document.querySelector('dialog[open]'))return;
      if(composing(event)){
        if(event.key==='Escape'||event.key==='Enter'||event.code?.startsWith('Key'))event.stopImmediatePropagation();
        return;
      }
      if(event.key!=='Escape')return;
      if(event.repeat){event.preventDefault();event.stopImmediatePropagation();return;}
      if(document.querySelector('.askc-back,[role="dialog"],[role="alertdialog"],.talk-menu'))return;
      const close=settingsOpen?closeSettings:
        editing(event)?null:pick?()=>setPick(null):tab?()=>setTab(null):null;
      if(!close)return;
      event.preventDefault();
      event.stopImmediatePropagation();
      close();
    };
    window.addEventListener('keydown',onKey,true);
    return ()=>window.removeEventListener('keydown',onKey,true);
  },[settingsOpen,pick,tab,closeSettings,setPick,setTab]);
}

// 편집 중인 값만 현재 탭 메모리에 둔다. 창을 닫아도 원래 대상에서만 복원한다.
// 업로드가 닫힌 뒤 끝나도 같은 대화의 첨부 상태를 갱신한다.
const drafts=new Map(),listeners=new Map();
export function usePanelDraft(key,initial=''){
  const get=()=>drafts.get(key)??initial;
  const subscribe=useCallback(fn=>{
    const subs=listeners.get(key)??new Set();
    listeners.set(key,subs);subs.add(fn);
    return ()=>{subs.delete(fn);if(!subs.size)listeners.delete(key);};
  },[key]);
  const value=useSyncExternalStore(subscribe,get);
  const set=next=>{
    const v=typeof next==='function'?next(get()):next;
    if(v===initial||(Array.isArray(v)&&!v.length))drafts.delete(key);
    else drafts.set(key,v);
    for(const fn of listeners.get(key)||[])fn();
  };
  return [value,set];
}

export const hasPanelDrafts=()=>drafts.size>0;
