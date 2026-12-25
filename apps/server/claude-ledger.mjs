import {DatabaseSync} from 'node:sqlite';
import {chmodSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';

const RECAP_MESSAGES=20;
const RECAP_LETTERS=12000;

function openPrivate(folder,name){
  const path=join(folder,name);
  const db=new DatabaseSync(path);
  chmodSync(path,0o600);
  db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=2000;');
  return db;
}

function textOf(content){
  if(typeof content==='string')return content;
  if(!Array.isArray(content))return '';
  return content.filter(block=>block.type==='text').map(block=>block.text).join('\n');
}

export function createClaudeLedger({folder,now=Date.now}){
  mkdirSync(folder,{recursive:true,mode:0o700});
  const states=openPrivate(folder,'state.db');
  const events=openPrivate(folder,'talk.sqlite');
  states.exec(`CREATE TABLE IF NOT EXISTS sessions(
    id TEXT PRIMARY KEY,title TEXT,status TEXT,updated_at INTEGER,created_at INTEGER,archived_at INTEGER,
    incognito INTEGER DEFAULT 0,ephemeral INTEGER DEFAULT 0,parent_id TEXT,permission_mode TEXT DEFAULT 'guard',
    queued_messages TEXT DEFAULT '[]',engine_id TEXT,started INTEGER DEFAULT 0,failure TEXT DEFAULT '')`);
  events.exec(`CREATE TABLE IF NOT EXISTS talk_events(
    session TEXT NOT NULL,seq INTEGER NOT NULL,at INTEGER NOT NULL,kind TEXT NOT NULL,body TEXT NOT NULL,
    PRIMARY KEY(session,seq))`);
  events.exec('CREATE TABLE IF NOT EXISTS talk_sessions(session TEXT PRIMARY KEY,last_seq INTEGER NOT NULL,open INTEGER DEFAULT 1)');

  const seconds=()=>Math.floor(now()/1000);
  const get=id=>states.prepare('SELECT * FROM sessions WHERE id=?').get(id)||null;

  function add({id,title}){
    states.prepare(`INSERT INTO sessions(id,title,status,updated_at,created_at,engine_id) VALUES(?,?,'idle',?,?,?)`)
      .run(id,title,seconds(),seconds(),id);
    events.prepare('INSERT INTO talk_sessions(session,last_seq) VALUES(?,0)').run(id);
  }

  function setStatus(id,status,failure=''){
    states.prepare('UPDATE sessions SET status=?,failure=?,updated_at=? WHERE id=?').run(status,failure,seconds(),id);
  }

  function append(id,kind,body){
    events.exec('BEGIN IMMEDIATE');
    try{
      events.prepare('UPDATE talk_sessions SET last_seq=last_seq+1 WHERE session=?').run(id);
      const seq=events.prepare('SELECT last_seq FROM talk_sessions WHERE session=?').get(id).last_seq;
      events.prepare('INSERT INTO talk_events VALUES(?,?,?,?,?)').run(id,seq,now(),kind,JSON.stringify(body));
      events.exec('COMMIT');
      return seq;
    }catch(error){
      events.exec('ROLLBACK');
      throw error;
    }
  }

  const markStarted=id=>states.prepare('UPDATE sessions SET started=1 WHERE id=?').run(id);
  const renew=(id,engineId)=>states.prepare('UPDATE sessions SET engine_id=?,started=0 WHERE id=?').run(engineId,id);
  const list=()=>states.prepare('SELECT * FROM sessions WHERE archived_at IS NULL ORDER BY updated_at DESC').all();

  function remove(id){
    states.prepare('DELETE FROM sessions WHERE id=?').run(id);
    events.prepare('DELETE FROM talk_events WHERE session=?').run(id);
    events.prepare('DELETE FROM talk_sessions WHERE session=?').run(id);
  }

  function recoverStopped(){
    const stopped=list().filter(row=>row.status==='running');
    for(const {id} of stopped){
      append(id,'turnEnd',{reason:'interrupted'});
      setStatus(id,'interrupted','app_closed');
    }
    return stopped.map(row=>row.id);
  }

  function recap(id){
    const rows=events.prepare(`SELECT body FROM talk_events WHERE session=?
      AND (kind='input' OR (kind='message' AND json_extract(body,'$.message.stopReason')='stop')) ORDER BY seq`).all(id);
    const lines=rows.map(row=>JSON.parse(row.body).message)
      .map(message=>`${message.role==='user'?'사용자':'나'}: ${textOf(message.content)}`);
    const [first='',...rest]=lines;
    return {first,recent:rest.slice(-RECAP_MESSAGES).join('\n\n').slice(-RECAP_LETTERS)};
  }

  function talk(id,after=0){
    return events.prepare(`SELECT seq,at,kind,body FROM talk_events WHERE session=? AND seq>?
      AND kind IN ('input','message','turnEnd') ORDER BY seq`).all(id,after)
      .map(({seq,at,kind,body})=>({seq,at,kind,message:JSON.parse(body).message}));
  }

  function close(){
    states.close();
    events.close();
  }

  return {folder,get,add,setStatus,append,markStarted,renew,list,remove,recoverStopped,recap,talk,close};
}
