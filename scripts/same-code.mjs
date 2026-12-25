import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {basename} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const officePackage=new URL('../apps/office/package.json',import.meta.url);
const requireFromOffice=createRequire(officePackage);
const {minifySync}=await import(pathToFileURL(requireFromOffice.resolve('rolldown/utils')).href);

function compact(name,source){
  const result=minifySync(name,source,{module:true,compress:true,mangle:true});
  if(result.errors?.length)throw new Error(`${name}: 코드를 읽지 못함`);
  return result.code;
}

export function isSameCode(name,before,after){
  return compact(name,before)===compact(name,after);
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
  const [base,...paths]=process.argv.slice(2);
  if(!base||!paths.length){
    console.log('쓰는 법: node scripts/same-code.mjs <기준 커밋> <파일...>');
    process.exit(2);
  }
  for(const path of paths){
    const before=execFileSync('git',['show',`${base}:${path}`],{encoding:'utf8',maxBuffer:32*1024*1024});
    const same=isSameCode(basename(path),before,readFileSync(path,'utf8'));
    console.log(`${path}: ${same?'동작 코드 같음':'동작 코드 다름'}`);
    if(!same)process.exitCode=1;
  }
}
