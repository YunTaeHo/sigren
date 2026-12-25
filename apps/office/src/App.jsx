import './day-window.css';
import './talk-work.css';
import './talk-now.css';
import './top-bar.css';
import {STAFF} from './staff.js';
import {usePanelEscape,composing,editing} from './right-panels.js';
import SectionBoundary from './SectionBoundary.jsx';
import CrewStrip from './CrewStrip.jsx';
import {Suspense,useLayoutEffect,useEffect,useMemo,useRef,useState,useCallback} from 'react';
import {Canvas} from '@react-three/fiber';
import {useReportMarks} from './report-state.js';
import {useLive,useIsMobile,usePageVisible,useVisibleInterval} from './live.js';
import WorldScene,{worldDpr} from './World.jsx';
import {watchDpr} from './dpr-watch.js';
import {buildModel} from './model.js';
import {getRuntimeOwner} from '../../../shared/owner-config.js';
import Onboarding from './Onboarding.jsx';
import {useOnboarding} from './useOnboarding.js';
import {MODEL_REF} from './TalkKit.jsx';
import {TeamRoster,MemberPanel,SessionPanel} from './SessionPanels.jsx';
import TopBar from './TopBar.jsx';
import MyTurn from './MyTurn.jsx';
import {useMyTurn} from './useMyTurn.js';
import {plazaGuests} from './plaza-guests.js';
import {turnBadge,turnCount} from './my-turn-words.js';
import {FpsProbe,SettingsPanel,Corner,DayWindow,ConfirmHost,LiveBadge} from './Hud.jsx';
import {askConfirm} from './ask.js';

const WORLD_CAM_MOBILE={fov:50,near:0.1,far:400,position:[0,30,34]};
const WORLD_CAM_DESKTOP={fov:42,near:0.1,far:400,position:[0,30,34]};
const WORLD_GL={antialias:true,powerPreference:'high-performance'};
const WORLD_DPR_MOBILE=[1,1.5];
const WORLD_DPR_DESKTOP=[1,2];
const HIDE_STYLE={display:'none'};
const HELP_MAP='WASD·방향키 = 이동(Shift 달리기) · 땅 클릭 = 그 자리로 · NPC·건물 클릭 = 걸어가서 열기 · E = 가까운 대상/대화 · Q = 내 차례 · Esc = 닫기';
const HELP_LIST='드래그 회전 · 휠 확대 · 캐릭터 클릭 = 대화 · Esc = 닫기';

export default function App(){
  const {snap,conn,lastAt}=useLive();
  const [ownerState,setOwnerState]=useState(()=>getRuntimeOwner());
  const [shutDown,setShutDown]=useState(false);
  const acceptOwner=useCallback(owner=>{
    globalThis.__SIGREN_OWNER__=owner;
    setOwnerState(owner);
  },[]);
  const onboarding=useOnboarding({onOwner:acceptOwner});
  const connectResident=useCallback(async resident=>{
    const isStaff=resident?.seatId==='staff-head'||resident?.isStaffHead||resident?.team==='staff'&&resident?.head;
    const path=isStaff?'/api/personal/connect-head':'/api/personal/connect-member';
    const res=await fetch(path,{
      method:'POST',
      headers:{'content-type':'application/json','x-sigren-action':'personal'},
      body:JSON.stringify(isStaff?{}:{seatId:resident?.seatId||'',teamId:resident?.team||''}),
    });
    const data=await res.json().catch(()=>({error:'network'}));
    if(data.ok&&data.owner){
      globalThis.__SIGREN_OWNER__=data.owner;
      setOwnerState(data.owner);
      if(data.sessionKey)setPick({type:'session',key:data.sessionKey,la:true});
    }
    return data;
  },[]);
  const openStaff=useCallback(()=>{
    const staffId=ownerState?.teamHeads?.staff;
    setTab(null);
    setPick({type:'session',key:staffId?`villager:${staffId}`:STAFF,la:!staffId?false:true});
  },[ownerState?.teamHeads?.staff]);
  const visible=usePageVisible();
  const mobile=useIsMobile();
  const [desktopDpr,setDesktopDpr]=useState(()=>worldDpr(WORLD_DPR_DESKTOP[1]));
  useEffect(()=>watchDpr(window,()=>setDesktopDpr(worldDpr(WORLD_DPR_DESKTOP[1]))),[]);
  const {marks:rMarks,legacy:rLegacy,err:markError}=useReportMarks();
  const model=useMemo(()=>buildModel(snap,Date.now(),{marks:rMarks,legacy:rLegacy,teamHeads:ownerState?.teamHeads}),[snap,rMarks,rLegacy,ownerState?.teamHeads]);
  const sessionKeys=(model?.sessions||[]).map(s=>s.key).sort().join();
  useEffect(()=>{
    let alive=true;
    fetch('/api/owner').then(r=>r.ok?r.json():null).then(data=>{
      if(!alive||!data?.owner)return;
      setOwnerState(prev=>{
        if(JSON.stringify(prev?.teamHeads||{})===JSON.stringify(data.owner.teamHeads||{}))return prev;
        globalThis.__SIGREN_OWNER__=data.owner;
        return data.owner;
      });
    }).catch(()=>{});
    return ()=>{alive=false;};
  },[sessionKeys]);
  const [pick,setPick]=useState(null);
  const [view]=useState(()=>localStorage.getItem('office-view2')==='list'?'list':'map');
  const fpsRef=useRef();
  const [prompt,setPrompt]=useState(null);
  const [settingsOpen,setSettingsOpen]=useState(false);
  const [tab,setTab]=useState(null);
  const [now,setNow]=useState(Date.now());
  useVisibleInterval(()=>setNow(Date.now()),15000,!!(tab||pick));
  MODEL_REF.current=model;
  const toggleTab=name=>setTab(current=>current===name?null:name);
  useEffect(()=>{if(pick&&pick.type!=='member')setTab(null);},[pick]);
  useEffect(()=>{
    const close=()=>setTab(null);
    window.addEventListener('sigren-close-drawer',close);
    return ()=>window.removeEventListener('sigren-close-drawer',close);
  },[]);
  useEffect(()=>{
    const onKey=event=>{
      if(event.defaultPrevented||editing(event)||composing(event)||event.repeat||event.metaKey||event.ctrlKey||event.altKey)return;
      if(document.querySelector('dialog[open],[role="dialog"]'))return;
      const name={KeyQ:'turn',KeyT:'team'}[event.code];
      if(!name)return;
      event.preventDefault();
      setPick(null);
      toggleTab(name);
    };
    window.addEventListener('keydown',onKey);
    return ()=>window.removeEventListener('keydown',onKey);
  },[]);
  const [fullChat,setFullChat]=useState(()=>{try{return localStorage.getItem('sigren-full-chat')==='1';}catch{return false;}});
  useEffect(()=>{try{localStorage.setItem('sigren-full-chat',fullChat?'1':'0');}catch{}},[fullChat]);
  const turn=useMyTurn();
  const visitorsKey=JSON.stringify(plazaGuests(turn));
  const visitors=useMemo(()=>JSON.parse(visitorsKey),[visitorsKey]);
  const closeSettings=useCallback(()=>setSettingsOpen(false),[]);
  const shutdownApp=useCallback(async()=>{
    if(!(await askConfirm('시그렌 마을을 끌까요? 저장한 이름과 대화 기록은 그대로 남아요.')))return;
    closeSettings();
    try{
      await fetch('/api/personal/shutdown',{
        method:'POST',
        headers:{'content-type':'application/json','x-sigren-action':'personal'},
        body:'{}',
      });
    }catch{}
    setShutDown(true);
  },[closeSettings]);
  const toggleSettings=useCallback(()=>{
    setPick(null);
    setTab(null);
    setSettingsOpen(current=>!current);
  },[]);
  useLayoutEffect(()=>{if(pick||tab)closeSettings();},[pick,tab,closeSettings]);
  usePanelEscape({settingsOpen,pick,tab,closeSettings,setPick,setTab});
  useEffect(()=>{localStorage.setItem('office-view2',view);},[view]);
  const askedTalk=useRef(new URLSearchParams(location.search).get('talk'));
  useEffect(()=>{
    const key=askedTalk.current;
    if(!key||!model?.sessions.some(session=>session.key===key))return;
    askedTalk.current=null;
    setPick({type:'session',key,la:true});
  },[model]);
  const openTurnFromCeoRoom=useCallback(()=>{setPick(null);setTab('turn');},[]);
  const onOpenSession=useCallback(key=>{setTab(null);setPick({type:'session',key,la:true});},[]);
  const replyFromReport=(key,report)=>{
    if(!MODEL_REF.current?.sessions.some(session=>session.key===key))return;
    setTab(null);
    setPick({type:'session',key,la:true,replyTo:report});
  };
  const talkFromTurn=(key,report)=>report?replyFromReport(key,report):onOpenSession(key);
  const selSession=pick?.type==='session'?model?.sessions.find(session=>session.key===pick.key):null;
  const selMember=pick?.type==='member'?model?.sessions.find(session=>session.key===pick.key):null;
  const canvasCamera=mobile?WORLD_CAM_MOBILE:WORLD_CAM_DESKTOP;
  const canvasDpr=mobile?WORLD_DPR_MOBILE:desktopDpr;
  const isListView=view==='list';

  return (
    <div className={`app ${mobile?'mobile':''} ${fullChat?'full-chat':''}`}>
      <header className="hud2">
        {markError&&<span role="alert">{markError}</span>}
        <div className="hud-brand"><b>시그렌 마을</b><span ref={fpsRef} className="fps"/><SectionBoundary><LiveBadge conn={conn} lastAt={lastAt}/></SectionBoundary></div>
        <TopBar tab={tab} onTab={name=>{setPick(null);toggleTab(name);}} turnBadge={turnBadge(turn)} onSettings={toggleSettings}/>
      </header>

      {!model&&<div className="loading">시그렌에 연결하는 중…</div>}
      {model&&(
        <SectionBoundary>
          <Canvas className="stage" style={isListView?HIDE_STYLE:undefined} frameloop={!visible||isListView?'never':'always'}
            shadows dpr={canvasDpr} camera={canvasCamera} gl={WORLD_GL}>
            <Suspense fallback={null}>
              <WorldScene visitors={visitors} model={model} mobile={mobile} talkOpen={!!selSession&&!!pick?.la}
                onOpenSession={onOpenSession} turnCount={turnCount(turn.data)} onOpenHuman={openTurnFromCeoRoom}
                onPrompt={setPrompt} boardOpen={tab==='turn'} panelOpen={tab==='turn'||!!pick}/>
            </Suspense>
            <FpsProbe target={fpsRef}/>
          </Canvas>
        </SectionBoundary>
      )}
      {model&&!tab&&<CrewStrip model={model} mobile={mobile} onTalk={onOpenSession}/>}
      {model&&!tab&&!pick&&prompt&&<div className="act-prompt"><kbd>E</kbd>{prompt}</div>}
      {model&&tab==='turn'&&<SectionBoundary><DayWindow title="내 차례" paused={!!(pick||settingsOpen)} onClose={()=>setTab(null)}>
        <MyTurn turn={turn} now={now} isKnown={key=>model.sessions.some(session=>session.key===key)} onTalk={talkFromTurn}/>
      </DayWindow></SectionBoundary>}
      {model&&tab==='team'&&pick?.type!=='member'&&<SectionBoundary>
        <TeamRoster model={model} onMember={session=>setPick({type:'member',key:session.key})}/>
      </SectionBoundary>}
      {selMember&&<SectionBoundary key={selMember.key}>
        <MemberPanel s={selMember} now={now} onClose={()=>setPick(null)} onConnectResident={connectResident}/>
      </SectionBoundary>}
      {settingsOpen&&model&&<SectionBoundary><SettingsPanel onGuide={()=>{closeSettings();onboarding.reopen();}}
        onConnection={()=>{closeSettings();onboarding.changeConnection();}} fullChat={fullChat} setFullChat={setFullChat}
        onClose={closeSettings} onShutdown={shutdownApp}/></SectionBoundary>}
      <SectionBoundary><ConfirmHost/></SectionBoundary>
      {selSession&&<SectionBoundary key={selSession.key}>
        <SessionPanel s={selSession} replyTo={pick.replyTo} la={!!pick.la} now={now} onClose={()=>setPick(null)} onConnectResident={connectResident}/>
      </SectionBoundary>}
      {model&&<SectionBoundary><Corner model={model}/></SectionBoundary>}
      {!mobile&&<footer className="help dim">{isListView?HELP_LIST:HELP_MAP}</footer>}
      {!shutDown&&<SectionBoundary>
        <Onboarding flow={onboarding} covered={!!(pick||settingsOpen||tab)} ownerCall={ownerState.call} onTalk={openStaff}/>
      </SectionBoundary>}
      {shutDown&&(
        <div className="askc-back" role="dialog" aria-modal="true" aria-label="마을 꺼짐">
          <div className="askc">
            <div className="askc-t">마을이 안전하게 꺼졌어요</div>
            <p className="dim small" style={{margin:'4px 0 8px'}}>저장한 이름과 대화 기록은 그대로 남아 있습니다. 다시 쓰실 때는 터미널에서 시그렌을 켠 명령을 다시 쳐 주세요.</p>
          </div>
        </div>
      )}
    </div>
  );
}
