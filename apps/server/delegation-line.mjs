const RETRY_AFTER=60000;

export function createDelegationLine({store,statusOf,lastSeqOf,send,isRunning,now=()=>Date.now()}){
  const lastTurns=new Map();
  const sending=new Set();
  const retryAt=new Map();

  const itemsOf=async()=>(await store.load())?.items||[];
  const isOpen=item=>item.status==='waiting'||(item.status==='pending'&&!item.forwarded);

  function inOrder(teamId,work){
    const turn=(lastTurns.get(teamId)||Promise.resolve()).then(work);
    lastTurns.set(teamId,turn.catch(()=>{}));
    return turn;
  }

  async function mustWait(sessionId){
    if(isRunning(await statusOf(sessionId)))return true;
    return (await itemsOf()).some(item=>item.sessionId===sessionId&&isOpen(item));
  }

  const canTry=id=>(retryAt.get(id)||0)<=now();
  const tryLater=id=>retryAt.set(id,now()+RETRY_AFTER);

  async function hasArrived(sent){
    return sent.arrival?await sent.arrival:Boolean(sent.ok);
  }

  async function mark(id,change){
    await store.update(draft=>{
      const target=(draft.items||[]).find(item=>item.id===id);
      if(target)Object.assign(target,change);
    });
  }

  async function sendOne(item){
    await mark(item.id,{status:'pending',baselineSeq:await lastSeqOf(item.sessionId)});
    if(await hasArrived(await send({sessionId:item.sessionId,text:item.instruction})))return;
    tryLater(item.id);
    await mark(item.id,{status:'waiting'});
  }

  async function sendWaiting(){
    const items=await itemsOf();
    const first=new Map();
    for(const item of items.filter(isOpen))if(!first.has(item.sessionId))first.set(item.sessionId,item);
    for(const item of first.values()){
      if(item.status!=='waiting'||sending.has(item.sessionId)||!canTry(item.id))continue;
      if(isRunning(await statusOf(item.sessionId)))continue;
      sending.add(item.sessionId);
      try{await sendOne(item);}
      finally{sending.delete(item.sessionId);}
    }
  }

  return {inOrder,mustWait,sendWaiting,hasArrived,canTry,tryLater};
}
