import {teamOf} from '../../../shared/game-rules/teams.js';

export const CREW_WORKING = '일하는 중';

const HANGUL_PATTERN = /[가-힣]/;
const IDENTIFIER_PATTERN = new RegExp([
  '(?:\\b(?:villager|orca):)?\\b(?=[A-Za-z0-9_-]*\\d)(?=[A-Za-z0-9_-]*[A-Za-z])[A-Za-z0-9_-]{12,}\\b',
  '\\b[0-9a-f]{6,8}(?:-[0-9a-f]{4}){0,4}[0-9a-f]*…?',
  '\\[(?:부탁|약속)\\s*[0-9a-f]{6,8}[^\\]]*\\]',
].join('|'), 'gi');

export function doingLine(session, maxLength = 60) {
  if (!session || session.zone !== 'work') return '';
  let text = String(session.doing || '').replace(/\s+/g, ' ').trim();
  if ((!text || text === '확인 안 됨') && teamOf(session) === 'sigren') return CREW_WORKING;
  if (!text) return '';
  const memoIndex = text.indexOf('… · ');
  if (memoIndex >= 0) text = text.slice(memoIndex + 4);
  else if (/^\[[^\]]*(배치|지시|부탁)/.test(text)) text = text.replace(/^\[[^\]]*\]\s*(·\s*)?/, '');
  text = text
    .replace(/^(읽기만 했음|수정함)\.?\s*(·\s*)?/, '')
    .replace(/^대기 중\s[^·]*·\s*/, '')
    .replace(/^·\s*/, '')
    .trim();
  if (!text || /^\[?시그렌 제작팀 · 실장\(인사\)가 배치/.test(text)) return '';
  text = humanText(text);
  if (!text) return '';
  const firstSentence = text.split(/(?<=[.!?])\s|\s-\s/)[0].replace(/[.。]$/, '').trim();
  return firstSentence.length > maxLength ? firstSentence.slice(0, maxLength - 1) + '…' : firstSentence;
}

export function humanText(rawText) {
  let cleaned = String(rawText || '')
    .replace(IDENTIFIER_PATTERN, ' ')
    .replace(/#\d+(?:\s*[·,]\s*#\d+)*/g, ' ');
  cleaned = cleaned.split(/\s+·\s+/).filter(part => HANGUL_PATTERN.test(part)).join(' · ');
  cleaned = cleaned.replace(/\b[A-Z][A-Z0-9]*(?:[ ,./&-]+[A-Z][A-Z0-9]*){1,}\b[.…]*/g, ' ');
  return cleaned
    .replace(/\(\s*\)|\[\s*\]/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s·,.:-]+|[\s·,:-]+$/g, '')
    .trim();
}

export function humanName(session, fallback = '이름 없는 AI') {
  const cleanedName = humanText(String(session?.name || '').replace(/^(\[[^\]]*\]\s*)+/, ''));
  return cleanedName && HANGUL_PATTERN.test(cleanedName) ? cleanedName : fallback;
}
