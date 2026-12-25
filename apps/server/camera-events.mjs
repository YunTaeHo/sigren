// 마을 카메라 진단 전용. 대화, 주소, 사용자 식별자, 좌표는 받지 않는다.
const kinds=['jump','slow','pause','invalid'];
const modes=['talk','meeting','return','follow','manual'];
const metrics=['ms','move','zoom','turn'];
export function cameraEvents(now=Date.now){
  const items=[];
  return {
    add(data){
      if(!data||!kinds.includes(data.kind)||!modes.includes(data.mode)||Object.keys(data).length!==6||
        !metrics.every(k=>Number.isInteger(data[k])&&data[k]>=0&&data[k]<=60000))return false;
      const at=now();
      const prev=items.findLast(x=>x.kind===data.kind&&x.mode===data.mode);
      if(prev&&at-prev.at<30000){
        prev.count++;
        for(const k of metrics)prev[k]=Math.max(prev[k],data[k]);
      }else{
        items.push({...data,at,count:1});
        if(items.length>100)items.shift();
      }
      return true;
    },
    list:()=>items.slice()
  };
}
