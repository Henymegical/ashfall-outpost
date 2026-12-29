import {basis} from '../shared/simulation/projection.js';

// Integrate translation in screen axes, not absolute projected coordinates.
// A camera orbit changes the coordinate system even when the actor stands still.
// During an orbit only actual movement of the world-space follow target advances
// the atmosphere, so rotating never drags the texture across the whole map.
export class AtmosphereCameraMotion {
  sample(cx,cy,yaw,position,elevation=0){
    const valid=Number.isFinite(position?.x)&&Number.isFinite(position?.y);
    const next={cx,cy,yaw,position:valid?{x:position.x,y:position.y}:null,elevation};
    const last=this.last;
    if(!last){this.x=cx;this.y=cy;}
    else if(yaw===last.yaw){this.x+=cx-last.cx;this.y+=cy-last.cy;}
    else if(next.position&&last.position){
      const {c,s,tilt}=basis(yaw);
      const dx=next.position.x-last.position.x,dy=next.position.y-last.position.y;
      this.x+=dx*c-dy*s;
      this.y+=(dx*s+dy*c)*tilt-(elevation-last.elevation);
    }
    this.last=next;
    return {x:this.x,y:this.y};
  }
}

// A layer's phase is calculated from the continuous atmospheric camera centre.
// A zoom change preserves the sample at the centre, instead of sliding the texture.
export const wrapPhase=(value,period)=>((value%period)+period)%period;
export function atmosphereTransform(cx,cy,w,h,zoom,time,layer){
  const k=Math.pow(zoom,layer.zoomPower);
  const x=cx*layer.parallax-time*layer.vx;
  const y=cy*layer.parallax-time*layer.vy;
  return {k,x,y,scaleX:layer.scale[0]*k,scaleY:layer.scale[1]*k,
    phaseX:(x-w/(2*k))/layer.scale[0],phaseY:(y-h/(2*k))/layer.scale[1]};
}