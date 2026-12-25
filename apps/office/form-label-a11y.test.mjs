import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const srcDir=path.join(path.dirname(fileURLToPath(import.meta.url)),'src');
const ARIA_LABEL_START_RE=/(?:^|\s)aria-label=(?:"([^"]*)"|'([^']*)'|\{)/;

function hasNonEmptyAriaLabel(attrs){
  const m=ARIA_LABEL_START_RE.exec(attrs);
  if(!m)return false;
  if(m[1]!==undefined)return m[1].trim().length>0;
  if(m[2]!==undefined)return m[2].trim().length>0;
  let i=m.index+m[0].length,depth=1,quote='';
  const start=i;
  while(i<attrs.length&&depth>0){
    const ch=attrs[i];
    if(quote){
      if(ch==='\\'){i+=2;continue;}
      if(ch===quote)quote='';
    }else if(ch==='"'||ch==="'"||ch==='`'){
      quote=ch;
    }else if(ch==='{'){
      depth+=1;
    }else if(ch==='}'){
      depth-=1;
    }
    i+=1;
  }
  if(depth!==0)return false;
  const expr=attrs.slice(start,i-1).trim();
  const lit=/^(?:'([^']*)'|"([^"]*)"|`([^`]*)`)$/.exec(expr);
  if(lit)return (lit[1]??lit[2]??lit[3]??'').trim().length>0;
  return expr.length>0;
}

function findAllTagsByMarker(text,tagName,marker){
  const results=[];
  let from=0;
  while(true){
    const idx=text.indexOf(marker,from);
    if(idx===-1)break;
    const start=text.lastIndexOf(`<${tagName}`,idx);
    assert.notEqual(start,-1,`<${tagName}> 시작 태그를 찾을 수 없음: ${marker}`);
    let i=start+tagName.length+1,depth=0,quote='';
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
    assert.ok(i<text.length,`<${tagName}> 닫는 꺾쇠를 찾을 수 없음: ${marker}`);
    results.push(text.slice(start+tagName.length+1,i));
    from=i+1;
  }
  return results;
}

test('화면의 글 입력창 2개에는 모두 비어 있지 않은 aria-label이 있다',()=>{
  const text=fs.readdirSync(srcDir).filter(f=>f.endsWith('.jsx')).sort().map(f=>fs.readFileSync(path.join(srcDir,f),'utf8')).join('\n');
  const checks=[
    ['textarea','ref={taRef} rows={2}',1],
    ['input','className="askc-in"',1],
  ];
  const missing=[];
  let checked=0;
  for(const [tag,marker,expected] of checks){
    const list=findAllTagsByMarker(text,tag,marker);
    assert.equal(list.length,expected,`${tag}(${marker}) 개수 불일치`);
    for(let idx=0;idx<list.length;idx++){
      checked+=1;
      if(!hasNonEmptyAriaLabel(list[idx]))missing.push(`${tag}(${marker})#${idx+1}`);
    }
  }
  assert.equal(checked,2,'점검 대상 입력창은 2개여야 함');
  assert.deepEqual(missing,[],`aria-label 빠진 입력창: ${missing.join(', ')}`);
});
