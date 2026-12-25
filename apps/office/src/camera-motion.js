import {Spherical,Vector3} from 'three';

// 숨긴 탭에서 돌아올 때 지난 시간을 한 프레임에 재생하지 않는다.
export const cameraStep=dt=>Math.min(dt,1/15);
export const ease=(rate,dt)=>1-Math.exp(-rate*cameraStep(dt));

const limit=(value,max)=>Math.max(-max,Math.min(max,value));

export function cameraMotion(camera){
  const delta=new Vector3(),from=new Spherical(),to=new Spherical();
  const last=new Vector3(),zoomPos=new Vector3();
  let talking=false,pending=0,scene=false,sceneDistance=null;
  // 작은 트랙패드 신호를 휠 한 칸으로 반복 처리하지 않고 한 프레임에 합산한다.
  function applyZoom(orbit){
    if(!pending)return;
    delta.subVectors(camera.position,orbit.target);
    const radius=Math.max(orbit.minDistance,Math.min(orbit.maxDistance,delta.length()*Math.exp(pending)));
    pending=0;
    if(scene)sceneDistance=radius;
    camera.position.copy(delta.setLength(radius)).add(orbit.target);
    orbit.update();
  }
  let initialized=false,saved=null,returning=false,following=false;

  // 반대편에서 돌아올 때도 시선 중심을 가로질러 최소 거리까지 파고들지 않는다.
  function approach(orbit,pos,target,dt){
    if(sceneDistance!==null)pos=zoomPos.subVectors(pos,target).setLength(sceneDistance).add(target);
    const a=ease(5,dt);
    from.setFromVector3(delta.subVectors(camera.position,orbit.target));
    to.setFromVector3(delta.subVectors(pos,target));
    const angle=to.theta-from.theta;
    // 느린 화면에서도 한 장면에 큰 회전이나 줌이 몰리지 않게 각 변화량을 제한한다.
    from.theta+=limit(Math.atan2(Math.sin(angle),Math.cos(angle))*a,Math.PI/12);
    from.phi+=limit((to.phi-from.phi)*a,Math.PI/12);
    const maxStep=from.radius*0.18;
    from.radius+=limit((to.radius-from.radius)*a,maxStep);
    orbit.target.lerp(target,Math.min(a,maxStep/(orbit.target.distanceTo(target)||1)));
    camera.position.setFromSpherical(from).add(orbit.target);
    const done=camera.position.distanceToSquared(pos)<1e-5 && orbit.target.distanceToSquared(target)<1e-5;
    if(done){camera.position.copy(pos);orbit.target.copy(target);}
    orbit.update();
    return done;
  }
  function stopDamping(orbit){
    const pos=camera.position.clone(),target=orbit.target.clone();
    const damping=orbit.enableDamping;
    orbit.enableDamping=false;
    orbit.update();
    orbit.enableDamping=damping;
    camera.position.copy(pos);
    orbit.target.copy(target);
    orbit.update();
  }
  return {
    // 자료를 기다리던 화면이 다시 보이면 같은 카메라의 레이아웃 효과가 재실행된다.
    initialize(orbit,k,mobile){
      if(initialized)return;
      const p=k.pos;
      camera.position.set(p.x+6,mobile?42:24,p.z+26);
      orbit.target.set(p.x+(mobile?0:4),0,p.z);
      orbit.update();
      initialized=true;
    },
    approach,
    applyZoom,
    wheel(orbit,k,event){
      if(talking)return;
      const {deltaY,deltaMode,ctrlKey}=event;
      if(!Number.isFinite(deltaY)||!deltaY)return;
      const unit=deltaMode===1?32:deltaMode===2?100:1;
      const step=deltaY*unit*(ctrlKey&&deltaMode===0?0.01:0.00052);
      if(!scene)this.manual(k);
      pending=limit(pending+step,0.12);
    },
    focus(orbit,k,active){
      // 대화가 복귀를 가려도 기존 이동 목적지와 줌은 그대로 둔다.
      if(active==='talk'){
        if(!talking){
          applyZoom(orbit);
          talking=true;
          following=false;
          stopDamping(orbit);
        }
        return;
      }
      talking=false;
      if(scene===active)return;
      applyZoom(orbit);
      scene=active;
      sceneDistance=null;
      if(active){
        if(!saved){
          saved={pos:camera.position.clone(),target:orbit.target.clone(),follow:k.follow};
          stopDamping(orbit);
        }
        returning=false;
        k.freeCam=false;
      }else if(saved){
        returning=true;
        last.copy(k.pos);
        k.follow=saved.follow;
      }
    },
    restore(orbit,dt){
      if(talking)return true;
      if(!returning)return false;
      if(approach(orbit,saved.pos,saved.target,dt)){
        saved=null;
        returning=false;
      }
      return true;
    },
    manual(k){
      k.follow=false;
      if(returning){returning=false;saved=null;}
    },
    follow(orbit,k,mobile,dt){
      if(talking)return;
      if(!k.freeCam||!k.follow){
        following=false;
        // 복귀 중 걷기 시작하면 복귀 지점도 함께 움직여 뒤늦게 따라붙지 않는다.
        if(returning&&k.follow){
          delta.subVectors(k.pos,last);
          saved.pos.add(delta);
          saved.target.add(delta);
          camera.position.add(delta);
          orbit.target.add(delta);
          last.copy(k.pos);
        }
        return;
      }
      // 캐릭터 이동량은 즉시 반영하고 수동 시점에서 남은 중심 차이만 줄인다.
      if(following){
        delta.subVectors(k.pos,last);
        camera.position.add(delta);
        orbit.target.add(delta);
      }
      following=true;
      last.copy(k.pos);
      delta.set(k.pos.x+(mobile?0:4),orbit.target.y,k.pos.z).sub(orbit.target);
      if(delta.lengthSq()===0)return;
      if(delta.lengthSq()>1e-6)delta.multiplyScalar(ease(8,dt));
      camera.position.add(delta);
      orbit.target.add(delta);
      orbit.update();
    }
  };
}
