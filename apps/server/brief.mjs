import {OFFICE_URL} from './office-address.mjs';
// 지시문에는 이 읽기 전용 도구의 위치만 넣는다. 인증값은 표준 출력이나 인자에 넣지 않는다.
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {RULES_VER} from '../../shared/protocol/dict-v1.js';

const key=process.argv[2];
if(!/^(villager|orca):[\w-]{6,100}$/.test(key||''))throw Error('invalid_key');
const tokenFile=process.env.SIGREN_BRIEF_TOKEN_FILE||fileURLToPath(new URL('./.sigren-runtime/agent-token',import.meta.url));
const base=(process.env.SIGREN_BRIEF_URL||OFFICE_URL)+'/api/agent';
const url=new URL(base+'/context');
url.searchParams.set('for',key);
const index=process.argv.indexOf('--delivery');
if(index!==-1){
 const id=process.argv[index+1];
 if(!/^[a-f0-9-]{36}$/.test(id||''))throw Error('invalid_delivery');
 url.searchParams.set('delivery',id);
}
if(!process.argv.includes('--full'))url.searchParams.set('rv',RULES_VER);
const res=await fetch(url,{headers:{'x-sigren-agent-token':(await readFile(tokenFile,'utf8')).trim()},redirect:'error',signal:AbortSignal.timeout(10000)});
if(!res.ok)throw Error('context HTTP '+res.status);
const ctx=await res.json();
if(index!==-1&&ctx.delivery?.id!==process.argv[index+1])throw Error('delivery_unavailable');
console.log(JSON.stringify(ctx));
const needsResponse=!['result','notice'].includes(ctx.delivery?.kind);
if(index!==-1)console.log('전달 문서의 구체적인 지시와 보고 조건을 우선 적용하세요. 결과·알림 수신 자체로 다시 보고하지 마세요. 남의 결과를 기다릴 때는 반복 확인하지 말고 차례를 끝내세요. 결과가 오면 시그렌이 깨웁니다. 비밀 출력 금지. 푸시·PR은 별도 승인 필요. 팀 전체 맥락이 필요할 때만 --delivery와 번호를 빼고 조회하세요.');
if(needsResponse&&process.env.SIGREN_BRIEF_TOKEN_FILE)console.log('답은 이 대화에 쉬운 한국어로 쓰면 마을 대화창에 그대로 보입니다. 따로 보고하지 마세요. 팀장 결과를 묶을 때만 처음 안내받은 「묶어 보고」를 한 번 쓰고, 그 과정은 답에 적지 않습니다.');
else if(needsResponse)console.log(`끝나면 한국어로 보고. 결정할 게 없으면 ask 생략. 전체 규칙은 --full로 다시 조회.
curl -sS '${base}/report' -H "x-sigren-agent-token: $(cat '${tokenFile}')" -H 'content-type: application/json' -d '{"key":"${key}","rv":"${ctx.rulesVer}","v":1,"kind":"done","status":"ok","result":"결론","why":"근거","ask":{"q":"대표님이 정할 것"},"ev":[{"t":"file","at":"경로:줄","out":"확인한 문구"}],"unk":[]}'
완료 근거가 없으면 kind=block, status=wait, ev=[], unk에 미확인 사항을 적으세요.`);
