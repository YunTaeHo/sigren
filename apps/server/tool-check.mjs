import {claudeLogin} from './claude-access.mjs';
import {claudeEnvironment,missingOptions} from './claude-command.mjs';
import {resolveClaudeCli} from './claude-cli-path.mjs';

const CHECK_TIMEOUT=8000;

export function createToolCheck({run,options={},resolveClaude=resolveClaudeCli,selected=()=>'claude',access=claudeLogin}){
  async function claudeState(){
    const cli=resolveClaude();
    if(!cli?.exists)return 'claude_not_installed';
    const environment=access.environment(claudeEnvironment(cli.path,options.env));
    const askClaude=args=>run(cli.path,args,{...options,env:environment,timeout:CHECK_TIMEOUT});
    try{
      if(missingOptions((await askClaude(['--help']))?.stdout).length)return 'claude_old';
    }catch{
      return 'unknown';
    }
    try{
      await askClaude(access.checkArguments);
      return 'ready';
    }catch(error){
      return access.isSignedOut(error)?'claude_not_logged_in':'unknown';
    }
  }

  const connections=[{id:'claude',label:'Claude Code',check:claudeState}];

  async function check(){
    const engine=selected();
    const choices=await Promise.all(connections.map(async({id,label,check:stateOf})=>({id,label,state:await stateOf()})));
    return {engine,state:choices.find(choice=>choice.id===engine).state,choices};
  }

  async function suggestedName(){
    try{
      const result=await run('/usr/bin/id',['-F'],{...options,timeout:CHECK_TIMEOUT});
      return String(result?.stdout||'').trim().slice(0,24);
    }catch{
      return '';
    }
  }

  return {check,suggestedName};
}
