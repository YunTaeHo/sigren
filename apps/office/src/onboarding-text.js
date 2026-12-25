export const CONNECTION_NAMES={claude:'Claude Code'};
export const toolHelp=state=>TOOL_HELP[state]||TOOL_HELP.unknown;

export const TOOL_HELP={
  claude_not_installed:{
    title:'Claude Code를 찾지 못했어요',
    todo:[
      '터미널에 이 줄을 붙여 넣어 설치해 주세요. `curl -fsSL https://claude.ai/install.sh | bash`',
      '터미널에 `claude`를 치고 화면 안내대로 본인 계정으로 로그인해 주세요.',
      'Claude 무료 요금제로는 쓸 수 없어요. Pro나 Max 같은 유료 요금제 또는 Console 계정이 있어야 해요.',
    ],
  },
  claude_not_logged_in:{
    title:'Claude Code 로그인이 필요해요',
    todo:['터미널에 `claude`를 쳐 주세요.','화면 안내대로 본인 계정으로 로그인해 주세요. 무료 요금제로는 쓸 수 없어요.'],
  },
  claude_old:{
    title:'Claude Code를 새 판으로 올려 주세요',
    todo:['터미널에 `claude update`를 쳐 주세요.','끝나면 아래 「다시 확인」을 눌러 주세요.'],
  },
  claude_new_tool:{
    title:'허락하지 않은 도구가 켜져 있어 멈췄어요',
    todo:['시그렌을 새 판으로 올려 주세요.','그래도 같으면 아래 「도움 받을 글 복사」를 눌러 주세요.'],
  },
  ready:{title:'AI가 준비됐어요',todo:[]},
  unknown:{
    title:'Claude Code 상태를 확인하지 못했어요',
    todo:['터미널에 `claude`를 쳐서 열리는지 봐 주세요.','그래도 같으면 아래 「도움 받을 글 복사」를 눌러 주세요.'],
  },
};

const FAILURES={
  claude_limit:'Claude 사용 한도에 닿았어요. 한도가 풀린 뒤 다시 눌러 주세요.',
  claude_unreachable:'Claude에 연결하지 못했어요. 인터넷을 확인하고 다시 눌러 주세요.',
  claude_failed:'Claude Code가 답하지 못하고 멈췄어요. 잠시 뒤 다시 눌러 주세요.',
  claude_silent:'오래 응답이 없어 멈췄어요. 다시 눌러 주세요.',
  app_closed:'시그렌이 꺼져서 하던 일이 멈췄어요. 다시 눌러 주세요.',
  staff_busy:'실장이 아직 말하는 중이에요. 잠시 뒤 다시 눌러 주세요.',
  staff_not_connected:'실장 연결이 풀렸어요. 다시 연결해 주세요.',
  task_unconfirmed:'실장에게 전해졌는지 아직 확인하고 있어요. 2분쯤 뒤 다시 눌러 주세요.',
  task_unreadable:'대화 기록을 읽지 못해 다시 보내지 않았어요. 「대화 보기」에서 전해졌는지 봐 주세요.',
  timeout:'아직 답을 받지 못했어요. 이미 전해졌을 수 있으니 잠시 뒤 다시 눌러 주세요. 두 번 보내지 않아요.',
  network:'마을 서버에 연결하지 못했어요. 시그렌을 다시 켜 주세요.',
  connect_unconfirmed:'실장이 이미 만들어졌는지 확인하지 못했어요. 잠시 뒤 다시 눌러 주세요.',
};

export const failureText=error=>FAILURES[error]||TOOL_HELP[error]?.title||'지금은 하지 못했어요. 잠시 뒤 다시 눌러 주세요.';

export function waitingText({arrived,slow,stopped}){
  if(stopped)return {title:'실장이 답하지 못하고 멈췄어요',body:'아래 까닭을 보고 다시 맡겨 주세요.'};
  if(!arrived&&!slow)return {title:'실장에게 전해졌는지 확인하고 있어요',body:'2분쯤 걸릴 수 있어요. 이 창을 닫아도 계속 확인해요.'};
  if(!slow)return {title:'실장이 답을 쓰고 있어요',body:'답이 오면 여기에 보여 드려요. 이 창을 닫아도 일은 계속돼요.'};
  if(arrived)return {title:'답이 오래 걸리고 있어요',body:'실장이 되묻고 있거나 멈췄을 수 있어요. 대화를 열어 봐 주세요.'};
  return {title:'실장에게 전해졌는지 확인하지 못했어요',body:'잠시 뒤 다시 맡겨 주세요. 이미 전해졌으면 두 번 보내지 않아요.'};
}

export function helpText({step,engine,state,error}){
  return [
    '시그렌 마을을 시작하다가 막혔어요.',
    `막힌 단계: ${step}`,
    `${CONNECTION_NAMES[engine]||'AI'} 상태: ${state?toolHelp(state).title:'확인 안 됨'}`,
    `마지막 안내: ${error?failureText(error):'없음'}`,
  ].join('\n');
}
