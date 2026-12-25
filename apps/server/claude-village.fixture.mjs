import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createFakeClaude} from './fake-claude.fixture.mjs';
import {createConversationServices} from './services-conversation.mjs';
import {createOwnerStore} from './owner-profile.mjs';
import {createPersonalConnect} from './personal-connect.mjs';
import {readConversation,readSessionStatus,sessionExists,setAllowedSessionsResolver} from './villager-conversation.mjs';
import {setOwnSessionsForWork} from './session-work.mjs';

export const settle=()=>new Promise(resolve=>setTimeout(resolve,20));
export async function until(check){
  for(let attempt=0;attempt<200;attempt++){
    if(await check())return;
    await new Promise(resolve=>setTimeout(resolve,10));
  }
  assert.fail('기다리던 상태가 오지 않음');
}

export async function village(context,script,{claude=true,findDelivery=()=>null,cliTimeoutSec=5,env={}}={}){
  const runtimeDir=await mkdtemp(join(tmpdir(),'sigren-claude-'));
  const ownerStore=createOwnerStore(runtimeDir);
  await ownerStore.save({name:'민지',call:'민지님',configured:true});
  const fake=createFakeClaude(script);
  const otherCalls=[];
  const open=()=>createConversationServices({
    runtimeDir,ownerStore,env:{PATH:'/usr/bin',...env},spawnProcess:fake.spawnProcess,findDelivery,
    run:async(command,args)=>{otherCalls.push([command,...args]);return {stdout:'{}'};},
    resolveClaude:()=>({path:claude?'/fake/claude':'',exists:claude}),
    getPort:()=>48499,staffTokenFile:join(runtimeDir,'staff-token'),
  });
  const services=await open();
  context.after(async()=>{await services.close().catch(()=>{});await rm(runtimeDir,{recursive:true,force:true});});
  const reply=(id,after,{finalOnly=true}={})=>readConversation(id,after?{after}:{})?.messages
    .filter(message=>message.role==='assistant'&&(!finalOnly||message.stopReason==='stop')).at(-1)||null;
  const connect=createPersonalConnect({
    ownerStore,run:services.run,resolveCli:services.connection.resolve,cliTimeoutSec,
    readReplyAfter:reply,readSessionStatus,sessionExists,
    readLastSeq:id=>readConversation(id,{})?.messages.at(-1)?.seq??0,
  });
  setAllowedSessionsResolver(()=>connect.readOwnSessionIdsSync());
  setOwnSessionsForWork(()=>connect.readOwnSessionIdsSync());
  context.after(()=>{setAllowedSessionsResolver(null);setOwnSessionsForWork(null);});
  return {runtimeDir,ownerStore,fake,otherCalls,services,connect,open};
}
