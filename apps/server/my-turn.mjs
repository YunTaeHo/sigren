import {failureNote} from './claude-command.mjs';
import {originOf} from './talk-source.mjs';
import {withoutDeliveryCommand} from './delivery-document.mjs';
import {questionRows,questionText,reportEntries} from './my-turn-questions.mjs';
import {DEFAULT_ROSTER,sessionIdForSeat} from '../../shared/game-rules/default-roster.js';

const STOPPED=new Set(['failed','interrupted']);
const newestFirst=(left,right)=>right.at-left.at;
const keyOf=id=>`villager:${id}`;

function stoppedRows(sessions){
  return sessions.filter(session=>STOPPED.has(session.status)).map(session=>{
    const at=session.updated_at*1000;
    return {kind:'stopped',key:keyOf(session.id),at,title:'하던 일이 멈췄어요',line:failureNote(session.failure),ids:[`${keyOf(session.id)}@${at}`]};
  });
}

function unsentRows(messages){
  return messages.filter(message=>message.state==='failed'&&originOf(message)==='human').map(message=>({
    kind:'unsent',key:message.key,at:message.at,title:'보낸 말이 전해지지 않았어요',
    line:message.label||withoutDeliveryCommand(message.text),ids:[`${message.key}@${message.at}`],
  }));
}

function unreadRows(reports,marks){
  return Object.entries(reports).flatMap(([key,report])=>reportEntries(report)
    .filter(entry=>!questionText(entry.ask))
    .map(entry=>({kind:'report',key,at:entry.at,title:entry.result,line:entry.why||'',report:{at:entry.at,result:entry.result},ids:[`${key}@${entry.at}`]}))
    .filter(row=>!marks[row.ids[0]]?.read||marks[row.ids[0]]?.later));
}


function withoutConfirmed(rows,confirmed){
  return rows.map(row=>({...row,ids:row.ids.filter(id=>!confirmed['ask:'+id])})).filter(row=>row.ids.length);
}

export function createMyTurn({ledger,ownerStore,delegations,reports,reportMarks,outbox,readOpenClaude}){
  const talks=new Map();

  function eventsOf(id){
    const known=talks.get(id)||{seq:0,events:[]};
    const fresh=ledger.talk(id,known.seq);
    if(fresh.length)talks.set(id,{seq:fresh.at(-1).seq,events:[...known.events,...fresh]});
    return talks.get(id)?.events||[];
  }

  async function namesOf(sessions){
    const heads=(await ownerStore.load())?.teamHeads||{};
    const titles=sessions.map(session=>[keyOf(session.id),session.title.replace(/^(\[[^\]]*\]\s*)+/,'')]);
    const seats=DEFAULT_ROSTER.map(entry=>[keyOf(sessionIdForSeat(heads,entry)),entry.label]);
    return Object.fromEntries([...titles,...seats]);
  }

  async function questions(sessions){
    const items=await delegations();
    const reported=reports.view();
    const keys=new Set([...Object.keys(reported),...sessions.map(session=>keyOf(session.id))]);
    return [...keys].flatMap(key=>{
      const id=key.slice('villager:'.length);
      const given=new Set(items.filter(item=>item.sessionId===id).map(item=>String(item.instruction).trim()));
      const senders={findDelivery:found=>outbox.list(key).find(message=>message.id===found),isDelegated:text=>given.has(text)};
      return questionRows({key,report:reported[key],events:eventsOf(id),senders});
    });
  }

  return async function readMyTurn(){
    const unsure=[];
    async function part(name,work,fallback){
      try{return await work();}catch{unsure.push(name);return fallback;}
    }
    const sessions=await part('talks',()=>ledger.list(),[]);
    const saved=await part('marks',()=>reportMarks.snapshot(),{marks:{},confirmed:{}});
    const [names,asked,openClaude]=await Promise.all([
      part('names',()=>namesOf(sessions),{}),
      part('questions',()=>questions(sessions),[]),
      part('openClaude',readOpenClaude,{state:'unknown',why:'unreadable',rows:[]}),
    ]);
    const unsent=await part('unsent',()=>unsentRows(outbox.list()),[]);
    const unread=await part('reports',()=>unreadRows(reports.view(),saved.marks),[]);
    const named=row=>({...row,name:names[row.key]||'이름 확인 안 됨'});
    return {
      questions:withoutConfirmed(asked,saved.confirmed).map(named).sort(newestFirst),
      stopped:withoutConfirmed([...stoppedRows(sessions),...unsent],saved.confirmed).map(named).sort(newestFirst),
      reports:unread.map(named).sort(newestFirst),openClaude,unsure,
    };
  };
}
