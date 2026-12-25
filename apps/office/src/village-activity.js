import {crewState} from './crew-status.js';
import {doingLine} from './doing.js';

const activity=(kind,label,detail='')=>({kind,label,detail});

export function activityFor(session){
  if(!session)return activity('unknown','확인 안 됨');
  const {state,why}=crewState(session);
  if(state==='stuck')return activity('blocked','멈춤',why);
  if(state==='wait')return activity('reportWait','답변 대기',why);
  if(state==='idle')return activity('idle','쉬는 중');
  if(state!=='work')return activity('unknown','확인 안 됨');
  const doing=doingLine({...session,zone:'work'},44);
  return activity('work','업무 진행',doing&&doing!=='일하는 중'?doing:'');
}
