import {useEffect} from 'react';

const FOCUSABLE='button:not(:disabled),a[href],input:not(:disabled),textarea:not(:disabled),[tabindex="0"]';

export function windowInFront(page=document){
  return Boolean(page.querySelector('dialog[open],[aria-modal="true"]'));
}

export function nextFocus(items,current,backward){
  if(!items.length)return null;
  const position=items.indexOf(current);
  if(position<0)return backward?items.at(-1):items[0];
  return items[(position+(backward?-1:1)+items.length)%items.length];
}

export function useKeepFocus(dialog,open){
  useEffect(()=>{
    if(!open)return;
    const keep=event=>{
      if(event.key!=='Tab'||!dialog.current)return;
      event.preventDefault();
      event.stopPropagation();
      const items=[...dialog.current.querySelectorAll(FOCUSABLE)];
      nextFocus(items,document.activeElement,event.shiftKey)?.focus();
    };
    window.addEventListener('keydown',keep,true);
    return ()=>window.removeEventListener('keydown',keep,true);
  },[dialog,open]);
}
