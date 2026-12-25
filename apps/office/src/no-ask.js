const NOTHING_TO_DECIDE=new RegExp([
  '^(?:(?:정할 것|결정할 것|물을 것|승인|결정|확인)(?:이|은|는)?\\s*[:：]?\\s*(?:필요(?:가)?\\s*)?)?',
  '(?:없음|없습니다)(?=$|[\\s\\p{P}·~])',
].join(''),'u');

export const saysNoAsk=ask=>NOTHING_TO_DECIDE.test(typeof ask==='string'?ask.trim():'');
