import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync,readdirSync,readFileSync,statSync} from 'node:fs';
import {join,relative} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

export const ROOT=fileURLToPath(new URL('..',import.meta.url));
const SKIPPED_FOLDERS=new Set(['node_modules','.git','.sigren-runtime']);
const LONGEST_KOREAN_WORD=6;
const SHORTEST_BINARY_WORD=5;
const NOISE_IN_BINARY=/^메일 주소 .*@(?![a-z0-9-]{2,}(?:\.[a-z0-9-]+)*\.[a-z]{2,}$)/;
const READABLE_IN_BINARY=/[\x20-\x7e가-힣]{12,}/g;

export const hashWord=word=>createHash('sha256').update(`sigren:${word.toLowerCase()}`).digest('hex').slice(0,20);

const WORDS_FILE=new URL('./company-words.json',import.meta.url);
export const BLOCKED_WORDS=new Set(existsSync(WORDS_FILE)?JSON.parse(readFileSync(WORDS_FILE,'utf8')):[]);

const CONVERSATION_ID=/\b[a-z]{4,10}:(?=[A-Za-z0-9]*[a-z])(?=[A-Za-z0-9]*[A-Z])(?=[A-Za-z0-9]*(?:\d|[A-Z]{2}))[A-Za-z0-9]{16}\b/g;

const MAIL=/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;

const ADDRESS_RULES=[
  ['메일 주소',MAIL,/@(?:[\w-]+\.)*(?:example\.(?:com|org|net|invalid)|test(?:\.evil)?|invalid|b\.c)$/],
  ['슬랙 번호',/\b[CUDGTBW]0[A-Z0-9]{8,10}\b/g,/^[CUDGTBW]0+\d$/],
  ['구글 문서 주소',/docs\.google\.com\/(?:spreadsheets|document|presentation)\/d\/[\w-]{20,}/g,null],
  ['노션 주소',/notion\.(?:so|site)\/[\w-]*[0-9a-f]{32}/g,null],
  ['슬랙 공간 주소',/\b[\w-]+\.slack\.com/g,/^(?:api|app|files|example|x|mock|wss-primary|wss-backup|www)\.slack\.com$/],
  ['데이터베이스 주소',/\b[a-z0-9]{20}\.supabase\.co\b/g,null],
  ['배포 주소',/\b[\w-]+\.(?:vercel\.app|firebaseapp\.com|web\.app)\b/g,/^(?:example|my-app|demo)\./],
  ['개인 폴더 경로',/\/Users\/[A-Za-z0-9._-]+/g,/^\/Users\/(?:a|test|mock|someone|me|name)$/],
  ['비공개망 주소',/\b[\w-]+\.[\w-]+\.ts\.net\b/g,/^(?:mac|phone|other|mock|office)\./],
  ['전화번호',/\b01[016789]-\d{3,4}-\d{4}\b/g,/^010-(?:0000|1234)-/],
  ['대화 번호',CONVERSATION_ID,/^[a-z]+:(?:Session\d{9}|mock\w+)$/],
];

function koreanWords(text){
  const words=new Set();
  for(const [run] of text.matchAll(/[가-힣]{2,}/g)){
    for(let start=0;start<run.length-1;start+=1){
      const shortest=start===0?2:3;
      for(let size=shortest;size<=LONGEST_KOREAN_WORD&&start+size<=run.length;size+=1){
        words.add(run.slice(start,start+size));
      }
    }
  }
  return words;
}

function latinWords(text){
  const spaced=text.replace(/([a-z0-9])([A-Z])/g,'$1 $2');
  const words=new Set();
  for(const source of [text,spaced]){
    for(const [word] of source.matchAll(/[A-Za-z][A-Za-z0-9]{2,}/g))words.add(word.toLowerCase());
  }
  return words;
}

const LICENSE_TEXT=/(?:^|\/)(?:THIRD_PARTY_NOTICES\.txt|scripts\/notice-texts\/[\w-]+\.txt)$/;
const knownHashes=new Map();
function isBlocked(word){
  if(!knownHashes.has(word))knownHashes.set(word,hashWord(word));
  return BLOCKED_WORDS.has(knownHashes.get(word));
}

export function findCompanyText(text){
  const found=[...latinWords(text),...koreanWords(text)].filter(isBlocked).map(word=>`막은 낱말 「${word}」`);
  for(const [label,pattern,allowed] of ADDRESS_RULES){
    for(const [value] of text.matchAll(pattern)){
      if(!allowed?.test(value))found.push(`${label} ${value}`);
    }
  }
  return [...new Set(found)];
}

export function findInBytes(bytes){
  if(!bytes.includes(0))return findCompanyText(bytes.toString('utf8'));
  const found=[...latinWords(bytes.toString('latin1'))].filter(word=>word.length>=SHORTEST_BINARY_WORD&&isBlocked(word));
  const readable=bytes.toString('utf8').match(READABLE_IN_BINARY)||[];
  return [...new Set([...found.map(word=>`막은 낱말 「${word}」`),...readable.flatMap(findCompanyText).filter(reason=>!NOISE_IN_BINARY.test(reason))])];
}

function walk(folder){
  return readdirSync(folder,{withFileTypes:true}).flatMap(entry=>{
    if(SKIPPED_FOLDERS.has(entry.name))return [];
    const path=join(folder,entry.name);
    if(entry.isDirectory())return walk(path);
    return entry.isFile()?[path]:[];
  });
}

export function listFiles(folder){
  if(folder!==ROOT)return walk(folder);
  try{
    const command=['-C',folder,'ls-files','-z','--cached','--others','--exclude-standard'];
    const listed=execFileSync('git',command,{encoding:'utf8',stdio:['ignore','pipe','ignore']});
    const paths=listed.split('\0').filter(Boolean).map(name=>join(folder,name));
    return paths.filter(path=>statSync(path,{throwIfNoEntry:false})?.isFile());
  }catch{
    return walk(folder);
  }
}

export function checkFolder(folder=ROOT){
  return listFiles(folder).flatMap(path=>{
    const name=relative(folder,path).normalize('NFC');
    const found=[...findCompanyText(name),...findInBytes(readFileSync(path))];
    const kept=LICENSE_TEXT.test(name)?found.filter(reason=>!reason.startsWith('메일 주소 ')):found;
    return kept.map(reason=>`${name}: ${reason}`);
  });
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [first,...words]=process.argv.slice(2);
  if(first==='--hash'){
    for(const word of words)console.log(hashWord(word));
  }else{
    const problems=checkFolder(first||ROOT);
    console.log(problems.length?problems.join('\n'):'회사 글 없음');
    process.exitCode=problems.length?1:0;
  }
}
