const WANTS={permission:'허락을 기다려요',question:'질문의 답을 기다려요',answer:'답을 기다려요'};
const STATUS={busy:'일하는 중',waiting:'답 기다림',idle:'쉬는 중',unknown:'상태 확인 안 됨'};
const UNSURE={
  talks:'대화 목록',marks:'확인한 표시',names:'담당 이름',questions:'물어본 것',openClaude:'켜 둔 터미널 대화',unsent:'못 보낸 말',
  reports:'보고',
};
const WHY={
  claude_not_installed:'claude 명령을 찾지 못했어요.',
  unreadable:'claude agents --json이 답하지 않았어요. 터미널에서 claude update로 새 판을 받아 보세요.',
};

export const waitingRows=openClaude=>(openClaude?.rows||[]).filter(row=>row.status==='waiting');
export const statusWords=row=>STATUS[row.status]||STATUS.unknown;
export const waitingWords=row=>WANTS[row.wants]||WANTS.answer;
export const talkTitle=row=>row.name||row.folder;
export const openClaudeWhy=openClaude=>WHY[openClaude?.why]||WHY.unreadable;
export const unsureNames=data=>[...new Set(data.unsure.map(name=>UNSURE[name]||name))];

export function turnCount(data){
  if(!data)return 0;
  return data.questions.length+data.stopped.length+waitingRows(data.openClaude).length;
}

export function turnBadge({data,failed}){
  const count=turnCount(data);
  const isUnsure=failed||!data||data.openClaude.state!=='ok'||data.unsure.length>0;
  if(!isUnsure)return count||'';
  return count?`${count}+?`:'?';
}

export function statusSummary(rows){
  return Object.keys(STATUS).map(status=>[STATUS[status],rows.filter(row=>row.status===status).length])
    .filter(([,count])=>count).map(([label,count])=>`${label} ${count}`).join(' · ');
}
