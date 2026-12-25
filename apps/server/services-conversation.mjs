import {join} from 'node:path';
import {createClaudeEngine} from './claude-engine.mjs';
import {createClaudeLedger} from './claude-ledger.mjs';
import {createConnectionChoice} from './connection-choice.mjs';
import {createConversationRun} from './conversation-run.mjs';
import {createOpenClaude} from './open-claude.mjs';
import {isClaudeConversation,setLedgerFolder} from './conversation-source.mjs';
import {readableDelivery} from './delivery-document.mjs';
import {staffToolServer} from './staff-tools.mjs';
import {rosterHeadForTeam} from '../../shared/game-rules/default-roster.js';

export async function createConversationServices({
  runtimeDir,ownerStore,run,env,resolveClaude,getPort,staffTokenFile,findDelivery,spawnProcess,
}){
  const folder=join(runtimeDir,'claude');
  const ledger=createClaudeLedger({folder});
  setLedgerFolder(folder);
  ledger.recoverStopped();
  const staffTitle=rosterHeadForTeam('staff').roleTitle;
  const workFolder=join(folder,'work');
  const engine=createClaudeEngine({
    ledger,workFolder,resolveCli:resolveClaude,env,spawnProcess,
    toolServerFor:session=>session.title===staffTitle?staffToolServer({port:getPort(),tokenFile:staffTokenFile}):null,
    prepareText:text=>readableDelivery(text,findDelivery),
  });
  const readOpenClaude=createOpenClaude({
    run,resolveClaude,env,ownFolder:workFolder,ownSessionIds:()=>ledger.list().map(session=>session.engine_id),
  });
  const connection=await createConnectionChoice({runtimeDir,ownerStore,resolveClaude});

  function readStop(id){
    if(!isClaudeConversation(id))return null;
    const session=ledger.get(id);
    return session?{status:session.status,failure:session.failure}:null;
  }

  async function close(){
    await engine.stop();
    ledger.close();
  }

  return {
    connection,engine,ledger,readOpenClaude,readStop,close,
    run:createConversationRun({run,engine}),
  };
}
