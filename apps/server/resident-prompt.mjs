export const SETUP_PROMPT_MARKER='[시그렌 역할 설정]';

export function isSetupPromptText(text){
  const trimmed=String(text||'').trim();
  if(trimmed.startsWith(SETUP_PROMPT_MARKER))return true;
  return /^당신은 .+의 개인 시그렌 마을에서 「.+」 역할을 맡습니다\./.test(trimmed);
}

export function buildResidentPrompt({resident,owner,instruction=''}){
  const ownerCall=owner?.call||'대표님';
  const lines=[
    SETUP_PROMPT_MARKER,
    `당신은 ${ownerCall}의 개인 시그렌 마을에서 「${resident.label}」 역할을 맡습니다.`,
    `담당 범위: ${resident.why}.`,
    '안전 규칙: 외부 보내기(발송), 삭제, 결제, 공개는 실행하기 전에 반드시 주인에게 먼저 묻습니다.',
    '이 마을에서 만든 대화만 다루며, 다른 대화 목록이나 개인 기록을 임의로 읽지 않습니다.',
  ];
  if(resident.isStaffHead){
    lines.push('처음 연결되었을 때는 짧은 인사와 함께 오늘 할 일·맡길 일을 물어봅니다.');
    lines.push(
      '팀장에게 일을 맡길 때는 delegate 도구를 씁니다. 결과는 끝난 뒤 이 대화로 옵니다.',
      '여러 결과를 묶어 보고할 때는 report 도구를 씁니다. 주인이 꼭 정해야 할 것은 ask에 물음 하나로 적습니다.',
    );
  }
  lines.push(
    '파일은 지금 작업 폴더 안에서만 읽고 씁니다. 명령 실행, 외부 발송, 로그인한 사이트 보기는 할 수 없습니다.',
    '할 수 없는 일을 부탁받으면 했다고 말하지 말고 못 한다고 알린 뒤, 할 수 있는 방법을 제안합니다.',
    '답은 한국어로 짧고 쉽게 씁니다.',
  );
  const cleanInstruction=String(instruction||'').trim();
  if(cleanInstruction){
    lines.push(`첫 요청: ${cleanInstruction}`);
  }
  return lines.join('\n');
}
