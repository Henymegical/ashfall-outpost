export const BASE_YAW=-30;
export const cameraSettings={pitch:45,yaw:BASE_YAW};

export function basis(yaw=cameraSettings.yaw){
  const radians=yaw*Math.PI/180;
  return {c:Math.cos(radians),s:Math.sin(radians),tilt:Math.sin(cameraSettings.pitch*Math.PI/180)};
}
export function project(x,y){
  const {c,s,tilt}=basis();
  return {x:x*c-y*s,y:(x*s+y*c)*tilt};
}
export function unproject(x,y){
  const {c,s,tilt}=basis();
  return {x:x*c+y*s/tilt,y:y*c/tilt-x*s};
}
export function footprint(x,y,w,h){
  return [project(x,y),project(x+w,y),project(x+w,y+h),project(x,y+h)];
}
// Synchronous only. Local authoritative ticks use the same frame as the server.
export function withYaw(yaw,fn){
  const old=cameraSettings.yaw;
  try {cameraSettings.yaw=yaw;return fn();}
  finally {cameraSettings.yaw=old;}
}
export function reproject(p,from,to=cameraSettings.yaw,z=0){
  const {c,s,tilt}=basis(to-from),y=p.y+z;
  return {x:p.x*c-y*s/tilt,y:p.x*s*tilt+y*c-z};
}
export function outputArrow(dir){
  const turn=Math.round((cameraSettings.yaw-BASE_YAW)/90);
  return ['↗','↘','↙','↖'][((dir+turn)%4+4)%4];
}
export class Orbit {
  constructor(yaw=BASE_YAW){this.yaw=this.target=yaw;}
  turn(sign){
    this.start=this.yaw;
    this.target+=Math.sign(sign)*90;
    this.elapsed=0;
  }
  advance(delta){
    if(this.yaw===this.target)return false;
    this.elapsed+=Math.min(delta,55);
    const t=Math.min(1,this.elapsed/410);
    this.yaw=t===1?this.target:this.start+(this.target-this.start)*t*t*(3-2*t);
    return true;
  }
}
