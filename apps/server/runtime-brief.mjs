import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {setBriefPath} from './delivery-document.mjs';

export async function writeRuntimeBrief(runtimeDir,port){
  const target=join(runtimeDir,'brief.mjs');
  const body=[
    `process.env.SIGREN_BRIEF_TOKEN_FILE=${JSON.stringify(join(runtimeDir,'agent-token'))};`,
    `process.env.SIGREN_BRIEF_URL=${JSON.stringify('http://127.0.0.1:'+Number(port))};`,
    `await import(${JSON.stringify(new URL('./brief.mjs',import.meta.url).href)});`,
    '',
  ].join('\n');
  await writeFile(target,body,{mode:0o600});
  setBriefPath(target);
  return target;
}
