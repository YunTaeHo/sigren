export const VIEW_KEY='sigren-talk-view';
const REQUEST_TAG_PATTERN=/\[(?:부탁|약속)[^\]]*\]\s*/g;
const COMMIT_PAREN_PATTERN=/\s*\((?=[^)]*(?:team\/|커밋|푸시|시험|테스트|빌드|\b[0-9a-f]{7,40}\b))[^)]*\)/g;
const COMMIT_HASH_PATTERN=/\b(?:커밋\s*)?[0-9a-f]{7,40}\b/g;
const AUTO_PREFIX_PATTERN=/^\s*\[(?:부탁 ·|시그렌 지켜보기)/;
const WATCH_PREFIX_PATTERN=/^\s*\[시그렌 지켜보기/;
const BUTTON_HEADER_PATTERN=/^\s*\[대표님[^\]]*\]\s*/;
const ABOUT_QUOTE_PATTERN=/^「(.*)」(?:에 대해:\s*(.*))?$/;
const HANGUL_PATTERN=/[가-힣]/;

export function cleanResult(text){
  return String(text||'').replace(REQUEST_TAG_PATTERN,'').replace(COMMIT_PAREN_PATTERN,'').replace(COMMIT_HASH_PATTERN,'')
    .replace(/\s{2,}/g,' ').replace(/\s+([.,·])/g,'$1').trim();
}

export function firstPart(text,max=280){
  const trimmed=String(text||'').trim();
  const paragraph=trimmed.split(/\n\s*\n/)[0].trim();
  const excerpt=paragraph.length>max?paragraph.slice(0,max-1)+'…':paragraph;
  return {text:excerpt,more:excerpt.length<trimmed.length};
}

function isVisibleAssistant(item){
  if(item.t!=='h'||item.h?.role!=='assistant')return true;
  return HANGUL_PATTERN.test(String(item.h?.text||''));
}

function isSummaryItem(item){
  if(item.t==='r')return !WATCH_PREFIX_PATTERN.test(String(item.r?.result||''));
  if(item.t==='me')return !item.work&&(item.m?.source==='human'||!AUTO_PREFIX_PATTERN.test(String(item.m?.text||'')));
  if(item.t==='h')return !item.work&&(item.h?.role==='assistant'?!item.h.partial:item.h?.source==='human');
  return false;
}

export function summaryItems(items,work=[]){
  const merged=[...(items||[]),...(work||[]).filter(item=>item.t==='r')].sort((left,right)=>(left.at||0)-(right.at||0));
  return merged.filter(isVisibleAssistant).filter(isSummaryItem);
}

export function myLine(text){
  const first=String(text||'').split('\n')[0];
  return first.replace(BUTTON_HEADER_PATTERN,'')
    .replace(ABOUT_QUOTE_PATTERN,(_match,subject,detail)=>detail?`「${subject}」 · ${detail}`:subject).trim()||first.trim();
}
