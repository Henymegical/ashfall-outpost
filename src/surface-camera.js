import {project,cameraSettings} from '../shared/simulation/projection.js';
import {terrainHeight} from '../shared/simulation/terrain.js';
import {graphicsSettings} from './graphics-settings.js';

const damp=(a,b,dt,tau)=>a+(b-a)*(-Math.expm1(-dt/tau));
export const CAMERA_HEIGHT_FRAMING=.22;
const MAX_CAMERA_OFFSET=48;
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const cap=(x,y,r)=>{const len=Math.hypot(x,y);return len>r?{x:x*r/len,y:y*r/len}:{x,y};};
const sample=(p,relief)=>({...project(p.x,p.y),z:relief?(relief.height??terrainHeight)(p.x,p.y):0});

// Only a render-camera target. The actor, network prediction, cursor
// projection, collision and simulation never use these filtered coordinates.
export class SurfaceCameraRig {
  constructor(relief=true,locked=()=>graphicsSettings.enabled('cameraLock')){this.relief=relief;this.locked=locked;}
  rebase(from,to){
    // Preserve screen-space lead, velocity and smoothing at a floating-origin change.
    const dx=from.x-to.x,dy=from.y-to.y,dz=from.z-to.z;
    const shift=project(dx,dy);
    this.last.x+=dx;this.last.y+=dy;
    this.stable.x+=shift.x;this.stable.y+=shift.y;this.stable.z+=dz;
    this.elevation+=dz;
    this.anchor.x+=shift.x;this.anchor.y+=shift.y-dz;
  }
  reset(position){
    const p=sample(position,this.relief);
    this.last={x:position.x,y:position.y};
    this.stable=p;this.elevation=p.z;this.lead={x:0,y:0};this.heightVelocity=0;
    this.anchor={x:p.x,y:p.y-p.z*(this.locked()?1:1+CAMERA_HEIGHT_FRAMING)};
    return {...this.anchor,reset:true,locked:this.locked()};
  }
  get zoomFactor(){return 1;}
  update(position,delta,moving){
    if(!this.anchor||this.locked())return this.reset(position);
    if(Math.hypot(position.x-this.last.x,position.y-this.last.y)>120)return this.reset(position);
    const dt=Math.max(1,Math.min(100,delta||16.667)),p=sample(position,this.relief);
    const diffX=p.x-this.stable.x,diffY=p.y-this.stable.y,diffZ=p.z-this.stable.z;
    // Ignore tiny authoritative correction noise when stationary against a wall.
    const threshold=moving?.42:1.15;
    const accepted=Math.hypot(diffX,diffY,diffZ)>threshold;
    const velocity=accepted&&moving?cap(diffX*1000/dt,diffY*1000/dt,330):{x:0,y:0};
    const rise=accepted&&moving?clamp(diffZ*1000/dt,-150,150):0;
    this.heightVelocity=damp(this.heightVelocity,rise,dt,moving?95:90);
    if(!moving&&Math.abs(this.heightVelocity)<.15)this.heightVelocity=0;
    if(accepted)this.stable=p;
    this.last={x:position.x,y:position.y};
    const leadTarget=cap(velocity.x*.095,velocity.y*.095,25);
    this.lead.x=damp(this.lead.x,leadTarget.x,dt,moving?105:82);
    this.lead.y=damp(this.lead.y,leadTarget.y,dt,moving?105:82);
    if(!moving&&Math.hypot(this.lead.x,this.lead.y)<.12)this.lead={x:0,y:0};

    // Elevation is damped independently, so a rise/valley has a soft vertical
    // motion instead of locking the player's feet to the centre on every frame.
    this.elevation=damp(this.elevation,this.stable.z,dt,118);
    if(Math.abs(this.elevation-this.stable.z)<.06)this.elevation=this.stable.z;
    const tx=this.stable.x+this.lead.x;
    // High ground frames more of the landscape ahead; low ground lowers the view.
    // Brief vertical anticipation accentuates climbing/descending without screen shake.
    const ty=this.stable.y-this.elevation*(1+CAMERA_HEIGHT_FRAMING)+this.lead.y-clamp(this.heightVelocity*.05,-6,6);
    const ax=damp(this.anchor.x,tx,dt,83),ay=damp(this.anchor.y,ty,dt,92);
    const foot={x:p.x,y:p.y-p.z};
    const offset=cap(ax-foot.x,ay-foot.y,MAX_CAMERA_OFFSET);
    this.anchor={x:foot.x+offset.x,y:foot.y+offset.y};
    const error=Math.hypot(this.anchor.x-tx,this.anchor.y-ty);
    if(error<.10&&!moving&&this.lead.x===0&&this.lead.y===0&&this.heightVelocity===0)this.anchor={x:tx,y:ty};
    return {...this.anchor,reset:false,locked:false};
  }
}

// Phaser's world bounds otherwise clamp the scroll even with an exact follow
// anchor. Preserve original bounds for an unlocked view, unless orbit has
// changed the coordinate frame (the normal orbit mode discards old bounds).
export function applyCameraFrame(rig,camera,anchor,frame){
  if(frame.locked&&camera.useBounds){
    const {x,y,width,height}=camera.getBounds();
    rig.suspendedBounds={x,y,width,height,yaw:cameraSettings.yaw};camera.removeBounds();
  }else if(!frame.locked&&rig.suspendedBounds){
    const b=rig.suspendedBounds;rig.suspendedBounds=null;
    if(!camera.useBounds&&b.yaw===cameraSettings.yaw)camera.setBounds(b.x,b.y,b.width,b.height);
  }
  anchor.setPosition(frame.x,frame.y);
  if(frame.reset)camera.centerOn(frame.x,frame.y);
}
