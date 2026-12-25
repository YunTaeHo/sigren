const TABS=[
  {id:'turn',label:'내 차례',shortcut:'Q',hint:'물어본 것, 멈춘 것, 다른 터미널에서 기다리는 것'},
  {id:'team',label:'팀',shortcut:'T',hint:'누가 무엇을 하는지 · 마을'},
];

export default function TopBar({tab,onTab,turnBadge,onSettings}){
  return (<>
    <nav className="tabs3">
      {TABS.map(({id,label,shortcut,hint})=><button key={id} className={`tab3 ${tab===id?'on':''}`} title={hint} onClick={()=>onTab(id)}>
        {label}<kbd>{shortcut}</kbd>{id==='turn'&&turnBadge?<i>{turnBadge}</i>:null}
      </button>)}
    </nav>
    <button className="tray gear" onClick={onSettings} title="설정">⚙ 설정</button>
  </>);
}
