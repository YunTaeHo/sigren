import {readFileSync} from 'node:fs';
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';
import {OPEN_ROSTER} from '../../shared/game-rules/default-roster.js';

const TEAMS=[...new Set(OPEN_ROSTER.filter(entry=>entry.head&&entry.team!=='staff').map(entry=>entry.team))];
const text=description=>({type:'string',description});
export const STAFF_TOOL_LIST=[
  {
    name:'delegate',
    description:'팀장에게 일을 맡깁니다. 결과는 끝난 뒤 이 대화로 돌아옵니다.',
    inputSchema:{type:'object',required:['teamId','instruction'],properties:{
      teamId:{type:'string',enum:TEAMS,description:'맡길 팀'},instruction:text('맡길 일'),
    }},
  },
  {
    name:'report',
    description:'주인의 「내 차례」에 결론을 올립니다. 주인이 정해야 할 것은 ask에 물음 하나로 적습니다.',
    inputSchema:{type:'object',required:['result','why'],properties:{
      result:text('결론 한 줄'),why:text('근거 한 줄'),ask:text('주인이 정할 것. 없으면 뺍니다'),
    }},
  },
];

export function staffToolServer({port,tokenFile}){
  return {
    command:process.execPath,args:[fileURLToPath(import.meta.url)],
    env:{SIGREN_STAFF_PORT:String(port),SIGREN_STAFF_TOKEN_FILE:tokenFile},
  };
}

export async function callStaffTool({name,input,port,token,send=fetch}){
  if(!STAFF_TOOL_LIST.some(tool=>tool.name===name))return {failed:true,text:'없는 도구입니다.'};
  const response=await send(`http://127.0.0.1:${port}/api/personal/${name}`,{
    method:'POST',headers:{'content-type':'application/json','x-sigren-staff-token':token},body:JSON.stringify(input||{}),
  });
  const outcome=await response.json();
  if(!response.ok||outcome.error)return {failed:true,text:`하지 못했습니다: ${outcome.error||response.status}`};
  if(name==='report')return {failed:false,text:'「내 차례」에 올렸습니다.'};
  return {failed:false,text:outcome.reply?`결과: ${outcome.reply}`:'맡겼습니다. 끝나면 결과가 이 대화로 옵니다.'};
}

export async function answerRequest(request,call){
  if(request.method==='initialize'){
    return {protocolVersion:request.params?.protocolVersion,capabilities:{tools:{}},serverInfo:{name:'sigren',version:'1.0.0'}};
  }
  if(request.method==='ping')return {};
  if(request.method==='tools/list')return {tools:STAFF_TOOL_LIST};
  if(request.method!=='tools/call')return null;
  let outcome;
  try{outcome=await call(request.params.name,request.params.arguments);}
  catch{outcome={failed:true,text:'시그렌에 연결하지 못했습니다.'};}
  return {content:[{type:'text',text:outcome.text}],isError:outcome.failed};
}

function serve(){
  const port=process.env.SIGREN_STAFF_PORT;
  const token=readFileSync(process.env.SIGREN_STAFF_TOKEN_FILE,'utf8').trim();
  const call=(name,input)=>callStaffTool({name,input,port,token});
  createInterface({input:process.stdin}).on('line',async line=>{
    const request=JSON.parse(line);
    if(request.id===undefined)return;
    const result=await answerRequest(request,call);
    const reply=result?{result}:{error:{code:-32601,message:'method not found'}};
    process.stdout.write(JSON.stringify({jsonrpc:'2.0',id:request.id,...reply})+'\n');
  });
}

if(process.argv[1]===fileURLToPath(import.meta.url))serve();
