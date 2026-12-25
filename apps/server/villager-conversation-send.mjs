import {villagerHeading} from './villager-message.mjs';
const busyStates = new Set(['active','running','working','in_progress','queued','pending']);
const idleStates = new Set(['completed','done','idle','ready','finished','success','stopped','cancelled','canceled','failed','error','interrupted']);
const defaultWait = ms => new Promise(resolve => setTimeout(resolve, ms));

export function createConversationSender({ cli, target, getState, latestSequence, wasSaved, run, wait = defaultWait }) {
  const attempts = new Map();
  let inFlight = false;
  // 저장은 끝났지만 첫 답을 기다리는 동안 상태 조회가 아직 idle일 수 있다.
  let resuming = false;
  return async function send(body) {
    const text = typeof body?.text === 'string' ? body.text.trim() : '';
    const id = body?.id;
    if (!text || text.length > (villagerHeading(text)?14000:12000) || text.includes('\0') || typeof id !== 'string' || !/^[a-f0-9-]{36}$/i.test(id)) return {status:'invalid'};
    const prev = attempts.get(id);
    if (prev && (prev.status === 'saved' || prev.status === 'accepted' || prev.status === 'queued' || prev.status === 'busy')) return prev;
    if (prev?.status === 'unconfirmed' && prev.before != null) { try { if (wasSaved(target, prev.before, text)) { const r={status:'saved'}; attempts.set(id, r); return r; } } catch {} }
    if (inFlight) return {status:'busy'};
    if (attempts.size >= 256) attempts.delete(attempts.keys().next().value);
    inFlight = true;
    attempts.set(id, {status:'busy'});
    let before = null;
    const done = status => { const result = {status, before}; attempts.set(id, result); return {status}; };
    try {
      before = latestSequence(target);
      const state = await getState(target);
      if (state === 'keychain') return done('keychain');
      const mode = !resuming && before !== null && idleStates.has(state) ? 'resume' : body.now ? 'steer' : 'queue';
      if (body.idleOnly && mode === 'queue') {
        if (resuming || busyStates.has(state)) return done('deferred');
        if (!body.fallback) return done('unknown_turn');
      }
      if (before === null && !busyStates.has(state) && !idleStates.has(state) && !state) return done('unavailable');
      const args = ['session', mode, '--host', 'local', '--json', ...(mode==='resume'?['--timeout','30s']:[]), '--', target, text];
      let exited = false, recognized = false;
      try {
        const command = Promise.resolve(run(cli, args, {timeout: mode==='resume'?39000:9000, maxBuffer:4*1024*1024}));
        if (mode === 'resume') {
          // 명령을 취소하지 않는다. 먼저 저장이 확인돼도 종료·실패는 끝까지 받아 둔다.
          resuming = true;
          const finish = () => { resuming = false; };
          const settled = command.then(finish, finish);
          while (resuming) {
            await Promise.race([settled, wait(300)]);
            if (!resuming) break;
            try { if (wasSaved(target, before, text)) return done('saved'); }
            catch { break; }
          }
        }
        const {stdout} = await command;
        exited = true;
        const value=JSON.parse(stdout.trim());
        recognized = value && typeof value==='object' && !value.error && !['failed','error','rejected'].includes(value.status);
      } catch (err) {
        if (err?.connectionCode === 'claude_busy') return done('deferred');
        if (!exited && /No keychain is available/i.test(String(err?.stderr??''))) return done('keychain');
      }
      for (let attempt = 0; attempt < 3 && before !== null; attempt++) {
        try { if (wasSaved(target, before, text)) return done('saved'); } catch { break; }
        if (attempt < 2) await wait(450);
      }
      if (mode === 'steer' && exited && recognized) return done('accepted');
      return done(mode === 'queue' && exited && recognized ? 'queued' : 'unconfirmed');
    } catch { return done('unconfirmed'); }
    finally { inFlight = false; }
  };
}
