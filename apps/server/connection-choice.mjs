import {join} from 'node:path';
import {createJsonStore} from './json-store.mjs';
import {CLAUDE_COMMAND} from './conversation-run.mjs';

export const CONNECTIONS=['claude'];

export async function createConnectionChoice({runtimeDir,ownerStore,resolveClaude}){
  const store=createJsonStore({file:join(runtimeDir,'connection.json'),initial:{engine:'',heads:{}},mode:0o600});
  const finders={claude:()=>({...resolveClaude(),command:CLAUDE_COMMAND})};
  let engine=(await store.load()).engine||CONNECTIONS[0];
  if(!CONNECTIONS.includes(engine))await choose(CONNECTIONS[0]);

  function resolve(){
    const {command,...found}=finders[engine]();
    return {...found,path:found.exists?command:'',engine};
  }

  async function choose(next){
    if(!CONNECTIONS.includes(next))return {ok:false,error:'invalid',status:400};
    if(next!==engine){
      const {teamHeads={}}=await ownerStore.load();
      const saved=await store.update(draft=>{
        draft.heads={...draft.heads,[engine]:teamHeads};
        draft.engine=next;
      });
      await ownerStore.save({teamHeads:saved.heads[next]||{}});
      engine=next;
    }
    return {ok:true};
  }

  return {selected:()=>engine,resolve,choose};
}
