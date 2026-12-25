import {isSetupPromptText} from './resident-prompt.mjs';
import {conversationFolder} from './conversation-source.mjs';
import {villagerRow,readWindow,withoutCitationTags} from './session-recent.mjs';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';

const validSession = id => typeof id === 'string' && /^[A-Za-z0-9_-]{6,100}$/.test(id);
let allowedSessionsResolver = null;
export function setAllowedSessionsResolver(resolver) {
  allowedSessionsResolver = typeof resolver === 'function' ? resolver : null;
}
function isSessionAllowed(target) {
  if (!validSession(target)) return false;
  if (!allowedSessionsResolver) return true;
  const allowed = allowedSessionsResolver();
  return Boolean(allowed && allowed.has(target));
}

function readDb(name, target, query) {
  const db = new DatabaseSync(join(conversationFolder(), name), { readOnly: true });
  try { return query(db); } finally { db.close(); }
}
function available(target) {
  if (!isSessionAllowed(target)) return false;
  return readDb('state.db', target, db => !!db.prepare(`SELECT 1 FROM sessions
    WHERE id=? AND incognito=0 AND (ephemeral=0 OR ?=1) AND archived_at IS NULL`).get(target,Number(Boolean(allowedSessionsResolver))));
}
function textOf(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.filter(item => item?.type === 'text' && typeof item.text === 'string').map(item => item.text).join('\n');
}
// 최근 공개 메시지 후보만 제한해서 읽고, 원본의 공개 텍스트 블록만 통과시킨다.
export function readLiveVillager(target,orders=[],window) {
  if (!available(target)) return [];
  return readDb('talk.sqlite', target, db => {
    const older=db.prepare(`SELECT seq, at, kind, body FROM talk_events
      WHERE session=? AND seq<? AND kind IN ('input','message') ORDER BY seq DESC LIMIT 60`);
    return readWindow('villager:'+target,orders,cursor=>older.all(target,cursor?.seq??Number.MAX_SAFE_INTEGER),
      row=>{
        const built=villagerRow(row,()=>[]);
        if(built&&built.role==='user'&&isSetupPromptText(built.text))return null;
        return built;
      },window);
  });
}
// true=있음, false=지워졌거나 보관됨, null=확인하지 못함(이때는 아무것도 바꾸지 않는다)
export function sessionExists(target) {
  if (!validSession(target)) return null;
  try {
    return readDb('state.db', target, db => !!db.prepare('SELECT 1 FROM sessions WHERE id=? AND archived_at IS NULL').get(target));
  } catch {
    return null;
  }
}
export function readSessionStatus(target) {
  if (!isSessionAllowed(target)) return '';
  try {
    return readDb('state.db', target, db => String(db.prepare(`SELECT status FROM sessions
      WHERE id=? AND incognito=0 AND (ephemeral=0 OR ?=1) AND archived_at IS NULL`).get(target,Number(Boolean(allowedSessionsResolver)))?.status || '').toLowerCase());
  } catch {
    return '';
  }
}
export function readConversation(target, { before, after } = {}) {
  if (!available(target)) return null;
  return readDb('talk.sqlite', target, db => {
    const forward = after !== undefined;
    const rows = db.prepare(`SELECT seq, at, kind, body FROM talk_events WHERE session=? AND seq ${forward ? '>' : '<'} ? AND
      ((kind='input' AND json_extract(body,'$.message.role')='user') OR
       (kind='message' AND json_extract(body,'$.message.role')='assistant' AND
        json_extract(body,'$.message.stopReason') IN ('stop','length','toolUse') AND
        (json_type(body,'$.message.content')='text' OR EXISTS (SELECT 1 FROM json_each(body,'$.message.content')
          WHERE json_extract(value,'$.type')='text' AND length(trim(json_extract(value,'$.text')))>0))))
      ORDER BY seq ${forward ? 'ASC' : 'DESC'} LIMIT 61`).all(target, after ?? before ?? Number.MAX_SAFE_INTEGER);
    const more = rows.length === 61;
    const page = rows.slice(0, 60);
    const cursor = page.at(-1)?.seq ?? null;
    if (!forward) page.reverse();
    const messages = page.flatMap(({ seq, at, kind, body: raw }) => {
      const body = JSON.parse(raw);
      const text = kind === 'message' ? withoutCitationTags(textOf(body.message?.content)) : textOf(body.message?.content);
      if (kind === 'input' && isSetupPromptText(text)) return [];
      const stopReason = kind === 'message' ? String(body.message?.stopReason || '') : '';
      return text.trim() ? [{ seq, at, role: kind === 'input' ? 'user' : 'assistant', text, files: [], ...(stopReason ? { stopReason } : {}) }] : [];
    });
    return { messages, cursor, more };
  });
}
export function sendChecksFor(allowed) {
  const ok = target => target === allowed && available(target);
  return {
    latestSequence: target => ok(target) ? readDb('talk.sqlite', target, db => {
      const row=db.prepare('SELECT last_seq FROM talk_sessions WHERE session=?').get(target);
      if(row&&Number.isFinite(row.last_seq))return row.last_seq;
      return db.prepare('SELECT coalesce(max(seq),0) AS last_seq FROM talk_events WHERE session=?').get(target)?.last_seq??0;
    }) : null,
    wasSaved: (target, after, text) => ok(target) && readDb('talk.sqlite', target, db => !!db.prepare(`SELECT 1 FROM talk_events WHERE session=? AND seq>?
      AND kind='input' AND json_extract(body,'$.message.role')='user'
      AND (json_extract(body,'$.message.content')=? OR json_extract(body,'$.message.content[0].text')=?) LIMIT 1`).get(target, after, text, text)),
  };
}
