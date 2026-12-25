import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const srcDir=path.join(path.dirname(fileURLToPath(import.meta.url)),'src');
const CLOSE_BODY_RE=/^\s*(?:[✕×]|\{\s*(?:'[✕×]'|"[✕×]")\s*\}|&times;|&#x2715;|&#10005;)\s*<\/button>/i;
const NAV_SYMBOL_BODY_RE=/^\s*(?:[‹›«»←→↑↓]|\{\s*(?:'[‹›«»←→↑↓]'|"[‹›«»←→↑↓]")\s*\}|&(?:lsaquo|rsaquo|laquo|raquo|larr|rarr|uarr|darr);)\s*<\/button>/i;

function attrPattern(name){
  return new RegExp(`(?:^|\\s)${name}=(?:"([^"]*)"|'([^']*)'|\\{([^}]*)\\})`);
}

function hasNonEmptyAttr(attrs,name){
  const match=attrPattern(name).exec(attrs);
  if(!match)return false;
  if(match[1]!==undefined)return match[1].trim().length>0;
  if(match[2]!==undefined)return match[2].trim().length>0;
  const expr=match[3].trim();
  const literal=/^(?:'([^']*)'|"([^"]*)")$/.exec(expr);
  if(literal)return (literal[1]??literal[2]??'').trim().length>0;
  return expr.length>0;
}

function findSymbolButtons(text,bodyRe=CLOSE_BODY_RE){
  const found=[];
  const tagRe=/<button\b/g;
  let m;
  while((m=tagRe.exec(text))!==null){
    let i=m.index+m[0].length,depth=0,quote='';
    while(i<text.length){
      const ch=text[i];
      if(quote){
        if(ch==='\\'){i+=2;continue;}
        if(ch===quote)quote='';
      }else if(ch==='"'||ch==="'"||ch==='`'){
        quote=ch;
      }else if(ch==='{'){
        depth+=1;
      }else if(ch==='}'){
        depth=Math.max(0,depth-1);
      }else if(ch==='>'&&depth===0){
        break;
      }
      i+=1;
    }
    if(i>=text.length)continue;
    const attrs=text.slice(m.index+m[0].length,i);
    const closeEnd=text.indexOf('</button>',i+1);
    if(closeEnd===-1)continue;
    const body=text.slice(i+1,closeEnd+'</button>'.length);
    if(!bodyRe||bodyRe.test(body)){
      const line=text.slice(0,m.index).split('\n').length;
      found.push({attrs,line});
    }
  }
  return found;
}

test('기호(✕·×)만 있는 버튼에는 모두 비어 있지 않은 aria-label이 있다',()=>{
  const files=fs.readdirSync(srcDir,{recursive:true}).filter(file=>file.endsWith('.jsx')).sort();
  assert.ok(files.length>0,'jsx 파일이 있어야 함');
  const missing=[];
  let checked=0;
  for(const file of files){
    const text=fs.readFileSync(path.join(srcDir,file),'utf8');
    for(const {attrs,line} of findSymbolButtons(text,CLOSE_BODY_RE)){
      checked+=1;
      if(!hasNonEmptyAttr(attrs,'aria-label'))missing.push(`${file}:${line}`);
    }
  }
  assert.ok(checked>=8,`점검한 ✕/× 버튼 수(${checked})가 예상보다 적음`);
  assert.deepEqual(missing,[],`aria-label 빠진 버튼: ${missing.join(', ')}`);
});

test('방향 기호(‹›«»←→↑↓)만 있는 버튼에는 모두 비어 있지 않은 aria-label이 있다',()=>{
  const files=fs.readdirSync(srcDir,{recursive:true}).filter(file=>file.endsWith('.jsx')).sort();
  const missing=[];
  for(const file of files){
    const text=fs.readFileSync(path.join(srcDir,file),'utf8');
    for(const {attrs,line} of findSymbolButtons(text,NAV_SYMBOL_BODY_RE)){
      if(!hasNonEmptyAttr(attrs,'aria-label'))missing.push(`${file}:${line}`);
    }
  }
  assert.equal(findSymbolButtons('<button>←</button>',NAV_SYMBOL_BODY_RE).length,1);
  assert.deepEqual(missing,[],`aria-label 빠진 방향 기호 버튼: ${missing.join(', ')}`);
});
