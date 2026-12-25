const ANSWER_HERE='다른 팀장에게 맡기지 말고 여기서 바로 답해 주세요. 어디에도 보내지 마세요.';

export const FIRST_TASKS=[
  {
    id:'compare',
    label:'시험 도구 둘 비교하기',
    text:`Node.js 시험 도구 Vitest와 기본으로 든 node:test를 작은 프로젝트 기준으로 비교해 주세요. 웹에서 찾아 짧은 표 하나, 추천 한 줄, 본 주소를 적어 주세요. ${ANSWER_HERE}`,
  },
  {
    id:'error',
    label:'오류 글 풀이 받기',
    text:`「TypeError: Cannot read properties of undefined (reading 'map')」 오류가 왜 나는지 쉬운 예시 코드로 설명하고, 고치는 순서를 세 가지로 알려 주세요. ${ANSWER_HERE}`,
  },
  {
    id:'plan',
    label:'오늘 개발할 일 정리하기',
    text:`오늘 개발할 일을 정리하고 싶어요. 할 일을 떠올릴 수 있게 짧은 질문 세 가지만 해 주세요. ${ANSWER_HERE}`,
  },
];

export const ONBOARDING_STEPS=[
  {id:'name',label:'이름'},
  {id:'tools',label:'연결 확인'},
  {id:'staff',label:'실장 연결'},
  {id:'task',label:'첫 일 맡기기'},
];

export function currentStep({named,ready,connected,task}){
  if(!named)return 'name';
  if(!connected)return ready?'staff':'tools';
  if(!task?.confirmed)return 'task';
  return 'done';
}
