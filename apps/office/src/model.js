import {teamOf} from '../../../shared/game-rules/teams.js';
import {DEFAULT_ROSTER,isOpenSeat,UNCONNECTED_LABEL,sessionIdForSeat} from '../../../shared/game-rules/default-roster.js';
import {getRuntimeOwner} from '../../../shared/owner-config.js';
import {DAYS,reportId,restoreCandidate} from './report-state.js';

export const STATUS={
  work:{label:'작업 중',color:'#3ddc97'},
  wait:{label:'기다림',color:'#ffb547'},
  alert:{label:'주의',color:'#ff5d6c'},
  idle:{label:'쉬는 중',color:'#6b7a90'},
  archive:{label:'지난 오류',color:'#4a5468'},
};
const ARCHIVE_AFTER_MS=3*3600*1000;

const zoneOf=row=>{
  const status=String(row.status||'');
  if(row.group==='attention'||/error|fail/.test(status))return 'alert';
  if(row.group==='running'||/running|working|busy/.test(status))return 'work';
  if(row.group==='waiting'||/wait|suspend|paused|approval/.test(status))return 'wait';
  return 'idle';
};

const listedSession=row=>({
  key:`villager:${row.id}`,
  provider:'villager',
  id:row.id,
  name:row.label||row.id.slice(0,8),
  status:row.status,
  group:row.group,
  updatedAt:row.updatedAt||null,
  doing:row.doing||null,
  zone:zoneOf(row),
  helper:!!row.parent,
});

const seatSession=(entry,key,id,extra)=>({
  key,
  provider:'villager',
  id,
  seatId:entry.seatId,
  name:entry.label,
  team:entry.team,
  head:entry.head?entry.team:null,
  headWhy:entry.why,
  zone:'idle',
  updatedAt:null,
  helper:false,
  ...extra,
});

function seatRoster(byKey,teamHeads){
  const rosterByKey=new Map();
  for(const entry of DEFAULT_ROSTER){
    const linkedId=sessionIdForSeat(teamHeads,entry);
    if(linkedId){
      const key=`villager:${linkedId}`;
      const seat=seatSession(entry,key,linkedId,{status:'idle',doing:'연결됨',unconnected:false});
      rosterByKey.set(key,entry);
      const {name,seatId,team,head,headWhy,helper,unconnected}=seat;
      byKey.set(key,byKey.has(key)?{...byKey.get(key),name,seatId,team,head,headWhy,helper,unconnected}:seat);
    }else if(isOpenSeat(entry)&&!byKey.has(entry.seatKey)){
      rosterByKey.set(entry.seatKey,entry);
      byKey.set(entry.seatKey,seatSession(entry,entry.seatKey,entry.seatId,{
        status:'unconnected',doing:UNCONNECTED_LABEL,unconnected:true,synth:true,
      }));
    }
  }
  return rosterByKey;
}

function isUnreadReport(session,report,{marks,legacy,now}){
  const id=reportId(session.key,report?.at),mark=marks?.[id];
  return !!(marks&&report?.at&&report.result&&!mark?.read&&!restoreCandidate(marks,legacy,id)
    &&(mark?.later||now-report.at<=DAYS*86400e3));
}

export function buildModel(snap,now=Date.now(),{marks=null,legacy={},teamHeads=null}={}){
  if(!snap)return null;
  const byKey=new Map();
  const source=snap.work?.villager||{};
  for(const row of [...(source.current||[]),...(source.recent||[])]){
    if(row?.id&&!byKey.has(`villager:${row.id}`))byKey.set(`villager:${row.id}`,listedSession(row));
  }
  const rosterByKey=seatRoster(byKey,teamHeads??getRuntimeOwner().teamHeads??{});
  const all=[...byKey.values()];
  const sessions=all.filter(session=>!session.helper||session.zone==='work');
  for(const session of sessions){
    session.unread=isUnreadReport(session,snap.reports?.[session.key],{marks,legacy,now});
    if(rosterByKey.has(session.key))continue;
    if(session.zone==='alert'&&session.updatedAt&&now-session.updatedAt>ARCHIVE_AFTER_MS)session.zone='archive';
    session.team=session.zone==='archive'?'archive':teamOf(session);
  }
  return {
    names:Object.fromEntries(all.map(session=>[session.key,session.name])),
    outbox:snap.outbox||{},
    reports:snap.reports||{},
    sessions,
  };
}

export function ago(ms,now=Date.now()){
  if(!ms)return '-';
  const minutes=Math.round((now-ms)/60000);
  if(minutes<1)return '방금';
  if(minutes<60)return `${minutes}분 전`;
  const hours=Math.floor(minutes/60);
  if(hours<24)return `${hours}시간 ${minutes%60}분 전`;
  return `${Math.floor(hours/24)}일 전`;
}
