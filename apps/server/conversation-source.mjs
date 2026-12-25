const CLAUDE_ID=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
let ledgerFolder='';

export const isClaudeConversation=id=>CLAUDE_ID.test(String(id||''));
export function setLedgerFolder(folder){ledgerFolder=String(folder||'');}

export function conversationFolder(){
  if(!ledgerFolder)throw new Error('ledger_not_ready');
  return ledgerFolder;
}
