import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { conversationFolder } from './conversation-source.mjs';

const groups = Object.freeze({
  running:'running', working:'running', active:'running', in_progress:'running',
  waiting:'waiting', queued:'waiting', pending:'waiting', ready:'waiting', suspended:'waiting', paused:'waiting',
  blocked:'attention', awaiting_approval:'attention', waiting_for_approval:'attention', errored:'attention', failed:'attention', error:'attention', aborted:'attention', interrupted:'attention', unknown:'attention',
  idle:'recent', done:'recent', completed:'recent', finished:'recent', success:'recent', stopped:'recent', cancelled:'recent', canceled:'recent',
});
export function category(status) { return Object.hasOwn(groups,status) ? groups[status] : 'attention'; }
const text = v => typeof v==='string' ? v.replace(/\s+/g,' ').trim().slice(0,150)||null : null;
const validId = id => typeof id==='string' && /^[A-Za-z0-9_-]{6,100}$/.test(id);
export function readVillagerMonitor({ path='', now=Date.now(), all=false, ownIds=null }={}) {
  let db;
  try {
    db=new DatabaseSync(path||join(conversationFolder(),'state.db'),{readOnly:true});
    const rows=db.prepare(`SELECT id, title, status, updated_at, parent_id FROM sessions
      WHERE archived_at IS NULL AND incognito=0 AND (ephemeral=0 OR id IN (SELECT value FROM json_each(?)))
      AND (? = 1 OR COALESCE(status,'unknown') NOT IN ('idle','completed','done','finished','success','stopped','cancelled','canceled','errored','failed','error','aborted','interrupted') OR updated_at >= ?)
      ORDER BY updated_at DESC, id`).all(JSON.stringify([...(ownIds||[])]),Number(all),Math.floor((now-86400000)/1000));
    return { checkedAt:now, listed:new Map(rows.filter(r=>validId(r.id)).map(r=>[r.id,{id:r.id,status:r.status??'unknown',label:text(r.title),...(r.parent_id?{parent:String(r.parent_id)}:{}),updatedAt:Number.isFinite(r.updated_at)?r.updated_at*1000:null}])) };
  } catch { return {checkedAt:now,reason:'unavailable'}; }
  finally { db?.close(); }
}
const historicalErrors=new Set(['errored','failed','error','aborted','interrupted']);
export function monitorSource(result, { now=Date.now(), recentLimit=8 }={}) {
  if(result.reason || !result.listed) return {availability:'offline',checkedAt:result.checkedAt??now};
  const entries=[...result.listed.values()].filter(row=>validId(row.id));
  const sort=(a,b)=>(b.updatedAt??0)-(a.updatedAt??0)||a.id.localeCompare(b.id);
  const current=entries.filter(r=>category(r.status)!=='recent'&&(!historicalErrors.has(r.status)||(r.updatedAt??0)>=now-86400000)).sort(sort);
  const recent=entries.filter(r=>category(r.status)==='recent'&&(r.updatedAt??0)>=now-86400000).sort(sort).slice(0,recentLimit);
  return {availability:result.partial?'partial':'online',checkedAt:result.checkedAt, current:current.map(r=>({...r,group:category(r.status)})),recent:recent.map(r=>({...r,group:'recent'}))};
}
