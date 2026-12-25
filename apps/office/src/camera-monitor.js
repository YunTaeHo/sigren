import {Vector3,Quaternion} from 'three';

// 좌표와 회전은 비교할 한 프레임만 보관한다. 기록에는 변화량과 동작 종류만 남긴다.
function record(event){
  fetch('/api/camera-events',{method:'POST',headers:{'content-type':'application/json','x-sigren-action':'camera-events'},
    body:JSON.stringify(event),redirect:'error',signal:AbortSignal.timeout(5000)}).catch(()=>{});
}
export function cameraMonitor(send=record,now=Date.now){
  const last=new Vector3(),angle=new Quaternion();
  let radius=0,manualUntil=0;
  const recent=new Map();
  function emit(kind,mode,ms=0,move=0,zoom=0,turn=0){
    const time=now(),key=kind+'/'+mode;
    if(time<(recent.get(key)??0))return;
    recent.set(key,time+10000);
    const metric=x=>Math.min(60000,Math.round(x));
    try{send({kind,mode,ms:metric(ms),move:metric(move),zoom:metric(zoom),turn:metric(turn)});}catch{}
  }
  return {
    manual(){manualUntil=now()+1000;},
    sample(camera,target,dt,mode){
      const distance=camera.position.distanceTo(target);
      if(!Number.isFinite(distance+camera.quaternion.lengthSq()+camera.fov)||distance===0){
        emit('invalid',mode);radius=0;return;
      }
      const ms=dt*1000;
      if(radius){
        const move=100*last.distanceTo(target)/radius;
        const zoom=100*Math.abs(distance/radius-1);
        const turn=angle.angleTo(camera.quaternion)*180/Math.PI;
        if(ms>1000)emit('pause',mode,ms);
        else if((zoom>25||turn>30||move>30)&&now()>=manualUntil)emit('jump',mode,ms,move,zoom,turn);
        else if(ms>200)emit('slow',mode,ms);
      }
      radius=distance;last.copy(target);angle.copy(camera.quaternion);
    }
  };
}
