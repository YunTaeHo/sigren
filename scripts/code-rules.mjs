import {execFileSync} from 'node:child_process';
import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {basename,dirname,join,normalize} from 'node:path';
import {fileURLToPath} from 'node:url';

export const MAX_LINE=160;
export const MAX_NEW_FILE_BYTES=20000;
const ROOT=fileURLToPath(new URL('..',import.meta.url));
const LIMITS_FILE='scripts/code-rules-limits.json';
const CORE_DOC='docs/시그렌_핵심.md';
const GUIDE='AGENTS.md';
const MAX_CORE_LINES=120;
const ENTRY_DOCS=['README.md',GUIDE,CORE_DOC];
const CODE=/^(apps|shared|scripts)\/.*\.(mjs|js|jsx)$/;
const IGNORED=/\.test\.(mjs|js)$|\/vendor\/|\/public\/|\/dist\//;
const COMMENT=/^\s*(\/\/|\/\*|\*\s|\*\/|\{\/\*)|[;,{})\]]\s+\/\/\s/;

export function measure(text){
  const lines=text.split('\n');
  return {
    comments:lines.filter(line=>COMMENT.test(line)).length,
    longLines:lines.filter(line=>line.length>MAX_LINE).length,
  };
}

export function findProblems(path,text,limit){
  const found=measure(text);
  const allowed=limit??{comments:0,longLines:0};
  const problems=[];
  if(found.comments>allowed.comments){
    problems.push(`${path}: 주석 ${found.comments}줄, 허용 ${allowed.comments}줄`);
  }
  if(found.longLines>allowed.longLines){
    problems.push(`${path}: ${MAX_LINE}자 넘는 줄 ${found.longLines}개, 허용 ${allowed.longLines}개`);
  }
  if(!limit&&Buffer.byteLength(text)>MAX_NEW_FILE_BYTES){
    problems.push(`${path}: 새 파일이 ${MAX_NEW_FILE_BYTES}바이트를 넘음`);
  }
  return problems;
}

export function lowerLimits(limits,files){
  const lowered={};
  for(const [path,text] of files){
    const limit=limits[path];
    if(!limit)continue;
    const found=measure(text);
    const comments=Math.min(limit.comments,found.comments);
    const longLines=Math.min(limit.longLines,found.longLines);
    lowered[path]={comments,longLines};
  }
  return lowered;
}

export function findBrokenLinks(doc,text,exists){
  const links=[...text.matchAll(/\]\(([^)#]+\.md)\)/g)].map(match=>match[1]);
  return links
    .map(link=>normalize(join(dirname(doc),link)))
    .filter(path=>!exists(path))
    .map(path=>`${doc}: 없는 문서 ${path}`);
}

function tableDocuments(guide){
  const documents=new Set();
  const divider=/^\|(?:\s*:?-+:?\s*\|){2,}$/;
  let fence='';
  let inTable=false;
  let previousRow=false;
  for(const line of guide.split(/\r?\n/)){
    const row=line.trim();
    if(fence){
      if(row.startsWith(fence))fence='';
      continue;
    }
    fence=row.match(/^`{3,}|^~{3,}/)?.[0]??'';
    const isRow=row.startsWith('|')&&row.endsWith('|');
    if(!isRow)inTable=false;
    if(previousRow&&divider.test(row))inTable=true;
    previousRow=isRow;
    if(!inTable)continue;
    for(const link of row.matchAll(/\[[^\]]+\]\(([^)#]+\.md)\)/g)){
      documents.add(normalize(link[1]));
    }
  }
  return documents;
}

export function findDocProblems(paths,read,exists){
  const problems=ENTRY_DOCS.flatMap(doc=>findBrokenLinks(doc,read(doc),exists));
  const names=new Set(paths.map(path=>basename(path)));
  const core=read(CORE_DOC);
  const lineCount=core.split('\n').length-Number(core.endsWith('\n'));
  if(lineCount>MAX_CORE_LINES)problems.push(`${CORE_DOC}: ${lineCount}줄, 허용 ${MAX_CORE_LINES}줄`);
  const mentioned=new Set([...core.matchAll(/`([^`]+\.(?:mjs|js|jsx))`/g)].map(match=>match[1]));
  for(const mention of mentioned){
    if(mention.includes('*'))continue;
    const known=mention.includes('/')?exists(mention):names.has(mention);
    if(!known)problems.push(`${CORE_DOC}: 없는 파일 ${mention}`);
  }
  for(const name of names){
    if(!/^(routes|services)-.*\.mjs$/.test(name)||name.includes('.test.'))continue;
    if(!mentioned.has(name))problems.push(`${CORE_DOC}: 빠진 파일 ${name}`);
  }
  const index=tableDocuments(read(GUIDE));
  for(const path of paths){
    if(!/^docs\/[^/]+\.md$/.test(path)||path===CORE_DOC||index.has(path))continue;
    problems.push(`${GUIDE}: 표에 빠진 문서 ${path}`);
  }
  return problems;
}

function trackedPaths(){
  const args=['-c','core.quotePath=false','ls-files','--cached','--others','--exclude-standard'];
  const output=execFileSync('git',args,{cwd:ROOT,encoding:'utf8',maxBuffer:32*1024*1024});
  return output.split('\n').filter(path=>path&&existsSync(join(ROOT,path)));
}

export function checkRepository({lower=false}={}){
  const read=path=>readFileSync(join(ROOT,path),'utf8');
  const paths=trackedPaths();
  const files=paths.filter(path=>CODE.test(path)&&!IGNORED.test(path)).map(path=>[path,read(path)]);
  const limits=JSON.parse(read(LIMITS_FILE));
  if(lower){
    writeFileSync(join(ROOT,LIMITS_FILE),JSON.stringify(lowerLimits(limits,files),null,1)+'\n');
  }
  return {
    problems:[
      ...files.flatMap(([path,text])=>findProblems(path,text,limits[path])),
      ...findDocProblems(paths,read,path=>existsSync(join(ROOT,path))),
    ],
    totals:files.map(([,text])=>measure(text)).reduce((sum,found)=>({
      comments:sum.comments+found.comments,
      longLines:sum.longLines+found.longLines,
    }),{comments:0,longLines:0}),
  };
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
  const {problems,totals}=checkRepository({lower:process.argv.includes('--lower')});
  console.log(`남은 주석 ${totals.comments}줄 · ${MAX_LINE}자 넘는 줄 ${totals.longLines}개`);
  for(const problem of problems)console.log(problem);
  process.exitCode=problems.length?1:0;
}
