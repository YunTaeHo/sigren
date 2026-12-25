import {useLayoutEffect,useState} from 'react';
import {MdText} from './RichText.jsx';
import {firstPart} from './talk-view.js';

const previewLength=900;

export function ChatText({text,partial=false,summary=false,openFull,fold=false,inline=false}){
  const [streamed,setStreamed]=useState(partial);
  const [expanded,setExpanded]=useState(false);
  useLayoutEffect(()=>{if(partial)setStreamed(true);},[partial]);
  const live=partial||streamed;
  const source=String(text??'');
  const preview=summary&&!live?firstPart(source):{text:source};
  const body=preview.text;
  const collapsible=fold&&!live&&body.length>previewLength;
  const shown=collapsible&&!expanded?body.slice(0,previewLength).replace(/\n[^\n]*$/,'')+' …':body;
  return <>
    {shown&&<MdText text={shown} inline={inline}/>}
    {collapsible&&<button className="link" onClick={()=>setExpanded(value=>!value)}>{expanded?'접기':'더 보기'}</button>}
    {preview.more&&openFull&&<button className="link small" onClick={openFull}>정본에서 전체 보기</button>}
  </>;
}
