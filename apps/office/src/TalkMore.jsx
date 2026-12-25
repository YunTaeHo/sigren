import {useEffect,useLayoutEffect,useRef,useState} from 'react';

// 입력칸 옆 ＋. 대화창 스크롤에 잘리지 않게 맨 위 층(popover)에 띄운다. Esc는 메뉴만 닫는다(right-panels.js가 비켜 준다).
export function TalkMore({items,label}){
  const [open,setOpen]=useState(false);
  const btn=useRef(null),menu=useRef(null);
  const close=focus=>{setOpen(false);if(focus)btn.current?.focus();};
  const rows=()=>[...menu.current.querySelectorAll('button:not(:disabled)')];
  useLayoutEffect(()=>{
    if(!open)return;
    const el=menu.current;
    const place=()=>{
      const r=btn.current.getBoundingClientRect();
      el.style.left=Math.max(8,Math.min(r.left,innerWidth-el.offsetWidth-8))+'px';
      el.style.bottom=innerHeight-r.top+6+'px';
      el.style.maxHeight=Math.max(120,r.top-14)+'px';
    };
    el.showPopover?.();place();rows()[0]?.focus({preventScroll:true});
    window.addEventListener('resize',place);window.addEventListener('scroll',place,true);
    return ()=>{window.removeEventListener('resize',place);window.removeEventListener('scroll',place,true);};
  },[open]);
  useEffect(()=>{
    if(!open)return;
    const out=e=>{if(!menu.current?.contains(e.target)&&!btn.current?.contains(e.target))setOpen(false);};
    document.addEventListener('pointerdown',out,true);
    return ()=>document.removeEventListener('pointerdown',out,true);
  },[open]);
  const key=e=>{
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close(true);return;}
    if(e.key==='Tab'){close(true);return;}
    const list=rows(),i=list.indexOf(document.activeElement);
    const to={ArrowDown:(i+1)%list.length,ArrowUp:(i<1?list.length:i)-1,Home:0,End:list.length-1}[e.key];
    if(to===undefined)return;
    e.preventDefault();list[to]?.focus();
  };
  return <>
    <button ref={btn} type="button" className="talk-plus" aria-label={label} aria-haspopup="menu" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>＋</button>
    {open&&<div ref={menu} className="talk-menu" popover="manual" role="menu" aria-label="더 보기" onKeyDown={key}>
      {items.map(x=><button key={x.key} type="button" role="menuitem" tabIndex={-1} disabled={x.disabled} title={x.title} onClick={()=>{close(true);x.act();}}>{x.label}</button>)}
    </div>}
  </>;
}
