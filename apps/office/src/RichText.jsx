import {Fragment} from 'react';

function renderInline(t,kp){
  const src=String(t).replace(/(?<!!)\[([^\]]+)\]\((?:file|https?|\/)[^)]*\)/g,'$1').replace(/<br\s*\/?>/gi,' ');
  const out=[];const re=/(!\[[^\]]*\]\([^)\s]+\)|\*\*[^*]+\*\*|`[^`]+`|~~[^~]+~~)/g;let last=0,m,i=0;
  while((m=re.exec(src))){if(m.index>last)out.push(src.slice(last,m.index));const v=m[0];
    if(v[0]==='!'){
      const alt=v.slice(2,v.indexOf(']'));
      out.push(<span key={kp+i++} className="dim">[이미지{alt?' · '+alt:''}]</span>);
      last=m.index+v.length;
      continue;
    }
    out.push(v[0]==='`'?<code key={kp+i++}>{v.slice(1,-1)}</code>:v[0]==='~'?<s key={kp+i++}>{v.slice(2,-2)}</s>:<b key={kp+i++}>{v.slice(2,-2)}</b>);last=m.index+v.length;}
  if(last<src.length)out.push(src.slice(last));return out;}
export function MdText({text,inline=false}){
  if(inline)return <>{renderInline(text,'inline')}</>;
  const lines=String(text||'').replace(/\r/g,'').split('\n');const blocks=[];let i=0;
  const cells=l=>l.trim().replace(/^\||\|$/g,'').split('|').map(c=>c.trim());
  while(i<lines.length){const l=lines[i];
    if(/^\s*```/.test(l)){const buf=[];i++;while(i<lines.length&&!/^\s*```/.test(lines[i]))buf.push(lines[i++]);i++;blocks.push(<pre key={'c'+i} className="md-pre">{buf.join('\n')}</pre>);continue;}
    if(/^\s*\|.*\|\s*$/.test(l)){const rows=[];while(i<lines.length&&/^\s*\|.*\|\s*$/.test(lines[i]))rows.push(lines[i++]);
      const body=rows.filter(r=>!/^\s*\|[\s:|-]+\|\s*$/.test(r)).map(cells);const head=/^\s*\|[\s:|-]+\|\s*$/.test(rows[1]||'')?body.shift():null;
      blocks.push(<div key={'t'+i} className="md-table"><table>{head&&<thead><tr>{head.map((c,k)=><th key={k}>{renderInline(c,'h'+k)}</th>)}</tr></thead>}<tbody>{body.map((r,j)=><tr key={j}>{r.map((c,k)=><td key={k}>{renderInline(c,'d'+k)}</td>)}</tr>)}</tbody></table></div>);continue;}
    const h=/^\s*(#{1,6})\s+(.*)$/.exec(l);if(h){blocks.push(<div key={'h'+i} className={'md-h md-h'+Math.min(h[1].length,3)}>{renderInline(h[2],'x')}</div>);i++;continue;}
    if(/^\s*([-*+]|\d+[.)])\s+/.test(l)){const items=[];while(i<lines.length&&/^\s*([-*+]|\d+[.)])\s+/.test(lines[i])){const mm=/^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(lines[i]);items.push({d:Math.min(Math.floor(mm[1].length/2),3),n:/\d/.test(mm[2])?mm[2]:null,t:mm[3]});i++;}
      blocks.push(<div key={'l'+i} className="md-list">{items.map((it,k)=><div key={k} className="md-li" style={{paddingLeft:(it.d*14+16)+'px'}}><span className="md-bul">{it.n||'•'}</span>{renderInline(it.t,'l'+k)}</div>)}</div>);continue;}
    if(/^\s*>\s?/.test(l)){const buf=[];while(i<lines.length&&/^\s*>\s?/.test(lines[i]))buf.push(lines[i++].replace(/^\s*>\s?/,''));blocks.push(<div key={'q'+i} className="md-quote">{renderInline(buf.join(' '),'q')}</div>);continue;}
    if(/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(l)){blocks.push(<hr key={'r'+i} className="md-hr"/>);i++;continue;}
    if(!l.trim()){i++;continue;}
    const buf=[];while(i<lines.length&&lines[i].trim()&&!/^\s*(```|\||#{1,6}\s|[-*+]\s|\d+[.)]\s|>)/.test(lines[i]))buf.push(lines[i++]);
    if(!buf.length)buf.push(lines[i++]);
    blocks.push(<p key={'p'+i} className="md-p">{buf.map((b,k)=><Fragment key={k}>{k>0&&<br/>}{renderInline(b,'p'+k)}</Fragment>)}</p>);}
  return <div className="md">{blocks}</div>;}
