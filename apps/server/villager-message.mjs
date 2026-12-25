import {containsSecret} from '../../shared/protocol/msg-v1.js';

const kinds={request:'요청',result:'결과',notice:'전달',decision:'결정 필요',instruction:'지시'};
const heading=/^\[(요청|결과|전달|결정 필요|지시)\] ([^\n]+)\n보낸 쪽: [^\n]+\n/;
const unknown='확인 안 됨';
const technical=/\b(?:promise|watch|meeting)\s+(?:edit|update|add|list|ask|ack)\b|[{}]|시그렌\s*3줄\s*보고|(?:^|\s)(?:curl|node|npm|npx|git|bash|sh|python3?|sudo|cd|cat|rm|POST|GET|PATCH|DELETE)\s|[\x60$]|https?:|(?:~|\.{0,2})\/[\w가-힣.-]+\/|\/(?:Users|tmp|api|home|var)\/|\b[\w.-]+\.(?:mjs|sh|md|json)\b|\b(?:brief|x-sigren-agent-token)\b/i;
function human(value,limit=160){
  const s=String(value??'')
    .replace(/\[(?:부탁|건의|약속|업무|요청|결과|전달|결정 필요|지시|대표[^\]]*지시|시그렌)[^\]]*\]/g,' ')
    .replace(/^(?:\[[^\]]+\]\s*)+/,'').replace(/^\s*\d+[.)]\s*/,'')
    .replace(/(?:orca|villager):[\w-]+(?:에게서|에게|의|이|가)?/gi,' ')
    .replace(/(?:업무|부탁|요청|세션|전달|회의|작업)\s*(?:번호|ID)\s*[:=]?\s*[\w-]+/gi,' ')
    .replace(/(?:\b(?:PR|TASK|SIG|WBS)[ -]?)?#\d+|\b[A-Z]{2,}-\d+\b|\bPR\s*\d+\b|\b\d{6,}\b|\b[0-9a-f]{7,}(?:-[0-9a-f]+)*\b|\b[A-Za-z0-9_-]{14,}\b/gi,' ')
    .replace(/https?:\/\/\S+|(?:~|\.{0,2})\/(?:[\w가-힣.-]+\/)+\S*/g,' ')
    .replace(/\s+/g,' ').replace(/^[\s:·,.)-]+|[\s·,-]+$/g,'');
  if(!s||technical.test(s)||containsSecret(s))return '';
  return s.length<=limit?s:s.slice(0,limit-1).trimEnd()+'…';
}
function sender(from){
  if(!from||from==='system')return '시그렌';
  if(from==='human')return '대표님';
  return unknown;
}
const field=/^(할 일|왜|이유|기한|마감|지킬 것|금지|정할 것|선택지|내용|제목|결론|근거|남은 일)\s*[:：]\s*(.*)$/;
function parts(body){
  const fields={},lines=[];
  // 한 줄로 보낸 명시적인 항목도 읽되 원문은 손대지 않는다.
  body=body.split(/\n(?:받았으면 먼저|끝나면 시그렌|핵심 금지|먼저 node|자료 위치|1\) 시작 전에|—$)/m)[0];
  // 문제·요청이 함께 있을 때만 별도 양식으로 읽는다. 일반 문장 속 ‘문제:’는 유지한다.
  const paired=/(?:^|\s)문제\s*[:：]/.test(body)&&/(?:^|\s)요청\s*[:：]/.test(body);
  if(paired)body=body.replace(/(^|\s)(문제|요청)\s*[:：]/g,(_,space,label)=>space+(label==='문제'?'이유':'할 일')+':');
  for(const raw of body.split(/\r?\n|\s+(?=(?:할 일|왜|이유|기한|마감|지킬 것|금지|정할 것|선택지|내용|제목|결론|근거|남은 일)\s*[:：])/)){
    const line=raw.trim();
    const m=field.exec(line);
    if(m){fields[m[1]]=m[2];continue;}
    const text=human(line);
    if(text&&/[가-힣a-z0-9]/i.test(text))lines.push(text);
  }
  return {fields,lines,paired};
}
export function villagerTitle(body){
  const {fields,lines,paired}=parts(String(body||''));
  const first=fields['제목']||(paired&&fields['할 일'])||lines[0]||fields['할 일']||fields['정할 것']||fields['내용']||'';
  return human(first.split(/(?<=[.!?])\s|\s+[·—]\s/)[0],54)||'요청 내용 확인';
}

// 배포 전 이미 대기 중이던 우체통 항목은 시그렌이 붙인 봉투만 해석한다.
export function legacyVillager(m){
  const ask=/^\[부탁 · ((?:orca|villager):[\w-]+)에게서\] ([\s\S]*?)\n\n받았으면 먼저 /.exec(m.text);
  if(ask)return {kind:'request',from:ask[1],body:ask[2]};
  const result=/^\[시그렌 지켜보기 결과\] ((?:orca|villager):[\w-]+)의 부탁 결과: ([\s\S]*?)(?:\n\(부탁 내용: ([\s\S]*)\))?$/.exec(m.text);
  if(result)return {kind:'result',from:result[1],body:result[2],original:result[3]};
  if(m.label&&!m.preset)return {kind:'notice'};
  return {kind:'instruction',from:'human'};
}

export function formatVillager(raw,meta){
  if(typeof raw!=='string'||!raw.trim())return raw;

  // 인증 정보 자체는 전달하지 않는다. 토큰 파일을 읽는 기존 명령은 값이 아니다.
  const content=[raw,meta?.body,meta?.original,meta?.title,meta?.why,meta?.ask,meta?.due,meta?.guard].join('\n');
  if(containsSecret(content)||/(?:password|secret|api[_-]?key|token|비밀번호)["']?\s*[:=]\s*["']?(?!\$\(|<)[\w.-]{6,}|\bBearer\s+[\w.-]+/i.test(content))throw Error('secret_detected');
  if(!meta&&heading.test(raw))return raw;
  const {kind='request',from,body=raw,title,original,why,ask,due,guard}=meta||{};
  const {fields:f,lines}=parts(body);
  const result=kind==='result';
  const subject=result?(original?villagerTitle(original):'이전 요청에 대한 답변'):human(title,54)||villagerTitle(body);
  const rows=['['+kinds[kind]+'] '+subject,'보낸 쪽: '+sender(from)];
  const add=(label,value,required=false)=>{
    const text=human(value);
    if(text||required)rows.push(label+': '+(text||unknown));
  };
  const main=f['할 일']||f['내용']||lines[0]||subject;
  if(result){
    const [conclusion,evidence]=body.split(' · 근거: ');
    add('결론',f['결론']||conclusion.split(/ · 물을 것: |\s+(?:근거|남은 일):/)[0],true);
    add('근거',why||f['근거']||evidence?.split(' · 물을 것: ')[0],true);
    add('남은 일',ask||f['남은 일']||body.split(' · 물을 것: ')[1],true);
  }else if(kind==='notice'){
    add('내용',main,true);
    add('할 일','없음');
  }else{
    if(kind==='decision'){
      add('정할 것',f['정할 것']||main,true);
      add('선택지',f['선택지']);
    }else{
      add('할 일',main,true);
      const second=f['할 일']?lines[0]:lines[1];
      if(second&&second!==main&&second!==subject)rows.push(second);
    }
    add('왜',why||f['왜']||f['이유']);
    add('기한',due||f['기한']||f['마감']);
    add('지킬 것',guard||f['지킬 것']||(f['금지']&&'금지 · '+f['금지']));
  }
  // 단순한 한 줄 외에는 인용·지시 순서·첨부·기계용 후속 명령을 원문 그대로 한 번 보관한다.
  if(raw!==main||body!==raw||result||kind==='decision')rows.push('—',raw);
  return rows.join('\n');
}

export function villagerHeading(text){
  const match=heading.exec(text);
  return match?(match[1]==='결과'?'부탁 결과 확인 · ':'')+(human(match[2],54)||unknown):null;
}
