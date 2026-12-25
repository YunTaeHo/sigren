export const SESSION_ID_RE=/^[A-Za-z0-9_-]{6,100}$/;

export function extractSessionId(stdout){
  const text=String(stdout||'').trim();
  try{
    const parsed=JSON.parse(text);
    const candidate=parsed?.session?.id||parsed?.sessionId||parsed?.id||parsed?.result?.id||'';
    if(SESSION_ID_RE.test(String(candidate)))return String(candidate);
  }catch{}
  const match=/"(?:sessionId|id)"\s*:\s*"([A-Za-z0-9_-]{6,100})"/.exec(text);
  return match?match[1]:'';
}

export function parseSessionRows(stdout){
  try{
    const doc=JSON.parse(String(stdout||'').trim());
    for(const value of [doc,doc?.result,doc?.data,doc?.result?.data]){
      if(Array.isArray(value))return value;
      if(Array.isArray(value?.sessions))return value.sessions;
      if(Array.isArray(value?.items))return value.items;
    }
  }catch{}
  return [];
}

const FINAL_STOP_REASONS=new Set(['stop','length']);
export const RUNNING_STATUSES=new Set(['running','working','active','in_progress','queued','pending']);

export function isFinishedResultEvent(event){
  if(!event||!String(event.text||'').trim())return false;
  const status=String(event.sessionStatus||'').toLowerCase();
  if(RUNNING_STATUSES.has(status))return false;
  const stopReason=String(event.stopReason||'');
  if(!FINAL_STOP_REASONS.has(stopReason))return false;
  return true;
}
