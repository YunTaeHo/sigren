import {spawn} from 'node:child_process';
import {existsSync,readFileSync} from 'node:fs';
import {mkdir} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';

export const PERSONAL_PORT=48470;
const NEEDED_NODE=[22,13];
const SCREEN=fileURLToPath(new URL('../office/dist/index.html',import.meta.url));
const HELP=`시그렌을 켭니다.

node apps/server/start-personal.mjs [--data 폴더] [--port 번호] [--no-open]

--data     자료를 둘 폴더. 안 적으면 ~/Library/Application Support/SigrenPersonal
--port     주소 번호. 안 적으면 ${PERSONAL_PORT}
--no-open  브라우저를 열지 않음
끄려면 이 터미널에서 Control+C를 누릅니다.`;

export function readOptions(args,home=homedir()){
  const {values}=parseArgs({args,options:{
    data:{type:'string'},port:{type:'string'},'no-open':{type:'boolean'},help:{type:'boolean'},
  }});
  const port=values.port===undefined?PERSONAL_PORT:Number(values.port);
  if(!Number.isInteger(port)||port<1024||port>65535)throw new Error('--port에는 1024부터 65535까지의 숫자를 적어 주세요.');
  const data=values.data?resolve(values.data):join(home,'Library/Application Support/SigrenPersonal');
  return {data,port,opens:!values['no-open'],help:Boolean(values.help)};
}

export function personalEnvironment({data,port},env=process.env){
  return {
    ...env,SIGREN_PORT:String(port),SIGREN_RUNTIME_DIR:join(data,'runtime'),SIGREN_NOTIFY:'0',
  };
}

export function missingPart({version=process.versions.node,hasScreen=existsSync(SCREEN)}={}){
  const [major,minor]=version.split('.').map(Number);
  if(major<NEEDED_NODE[0]||(major===NEEDED_NODE[0]&&minor<NEEDED_NODE[1])){
    return `Node.js ${NEEDED_NODE.join('.')} 이상이 필요해요. 지금은 ${version}이에요.`;
  }
  return hasScreen?'':'화면 파일이 없어요. 시그렌 폴더에서 먼저 이 줄을 쳐 주세요.\n(cd apps/office && npm ci && npx vite build)';
}

export async function runningAddress(data,ask=fetch){
  try{
    const port=readFileSync(join(data,'runtime/server.port'),'utf8').trim();
    if(!/^\d{2,5}$/.test(port))return '';
    const response=await ask(`http://127.0.0.1:${port}/api/health`,{signal:AbortSignal.timeout(3000)});
    return (await response.json()).ok?`http://127.0.0.1:${port}/office/`:'';
  }catch{
    return '';
  }
}

function show(address,opens){
  console.log(`시그렌 마을: ${address}`);
  if(opens&&process.platform==='darwin')spawn('/usr/bin/open',[address],{stdio:'ignore'}).on('error',()=>{});
}

async function start(){
  const options=readOptions(process.argv.slice(2));
  if(options.help){console.log(HELP);return;}
  const missing=missingPart();
  if(missing)throw new Error(missing);
  const running=await runningAddress(options.data);
  if(running){
    console.log('이미 켜져 있어요.');
    show(running,options.opens);
    return;
  }
  Object.assign(process.env,personalEnvironment(options));
  await mkdir(options.data,{recursive:true,mode:0o700});
  const {createSigrenApp}=await import('./sigren.mjs');
  const app=await createSigrenApp();
  const {port}=await app.listen();
  const stop=()=>{app.close().finally(()=>process.exit(0));};
  process.on('SIGINT',stop);
  process.on('SIGTERM',stop);
  show(`http://127.0.0.1:${port}/office/`,options.opens);
  console.log('끄려면 Control+C를 눌러 주세요. 저장한 이름과 대화는 남아요.');
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  start().catch(error=>{console.error(error.message);process.exitCode=1;});
}
