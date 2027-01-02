import {makePlanetCamera,planetScreenRay} from '../shared/simulation/planet-camera.js';
import {vadd,vsub,vscale,vnorm,vlength,vdot,sampleVolumeDensity,VOLUME_DIG_REACH,VOLUME_MAX_DIG_HEAT,volumeTemperature,manualVolumeDigPlan,planetSurfaceRadius} from '../shared/simulation/planet-volume.js';
import {raycastVolume} from '../shared/simulation/planet-volume-mesh.js';
import {riftStructureProtected} from '../shared/simulation/volume-rift-facility.js';

const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const smooth=x=>x*x*(3-2*x);
export const INTERIOR_PITCH=2*Math.PI/9;
const MIN_EYE_PITCH=Math.PI/9,MAX_EYE_PITCH=Math.PI/3;
export const INTERIOR_MIN_PITCH=-Math.PI*.29,INTERIOR_MAX_PITCH=Math.PI*.38;
export const createInteriorCameraRig=()=>({distance:null,probe:null});
// Fix the projected physical scale at the actor plane. The entire scene
// uses this lens, not an independently rescaled sprite. Actual camera-eye
// clearance and real occlusion are unchanged, and zoom remains user-driven.
export function stabilizeVolumeCameraScale(camera,position,pixelsPerUnit){
 const z=vdot(vsub(position,camera.eye),camera.view),perspective=camera.perspective??1;
 const fallback=vdot(vsub(camera.target,camera.eye),camera.view);
 const depth=z>camera.near?z:fallback;
 const w=camera.distance*(1-perspective)+depth*perspective;
 if(!Number.isFinite(w)||w<=.01||!Number.isFinite(pixelsPerUnit)||pixelsPerUnit<=0)return camera;
 return {...camera,scale:w*pixelsPerUnit};
}
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
// The normal exterior camera may look over a hill, but must never begin
// viewing inside the planet or through an artificial negative near plane.
// A mostly parallel top view is retained high above terrain; grazing views
// become a true perspective camera so near rays do not start inside rock.
export function safeVolumeExteriorCamera(world,base,position,pixelsPerUnit,density=sampleVolumeDensity){
 const radial=vnorm(base.eye),natural=planetSurfaceRadius(world,radial);let eye=vscale(radial,Math.max(vlength(base.eye),natural+8));
 // A hybrid lens laterally displaces near-plane rays. Actual terrain can
 // intersect the corners even if the nominal eye is already in the air.
 const clear=c=>{
  if(density(world,c.eye)>-1)return false;
  for(const x of [0,c.width/2,c.width])for(const y of [0,c.height/2,c.height]){
   const ray=planetScreenRay(c,x,y),near=vadd(ray.origin,vscale(ray.direction,c.near/Math.max(.001,vdot(ray.direction,c.view))));if(density(world,near)>-1)return false;
  }
  return true;
 };
 let result;
 // Increase the perspective fraction first; if even a true perspective
 // near plane is obstructed, lift the eye above the actual edited surface.
 for(let lift=0;lift<=40;lift++){
  if(lift)eye=vadd(eye,vscale(radial,8));
  if(density(world,eye)>-4)continue;
  const view=vnorm(vsub(base.target,eye)),right=vnorm(vsub(base.right,vscale(view,vdot(base.right,view)))),up=vnorm(cross(right,view)),distance=vlength(vsub(eye,base.target));
  const pitch=Math.asin(clamp(vdot(vnorm(base.target),vscale(view,-1)),-1,1)),low=1-smooth(clamp((pitch-.12)/.47,0,1));let perspective=lift?1:Math.max(base.perspective??1,.16+.84*low);
  while(true){
   result=stabilizeVolumeCameraScale({...base,eye,view,right,up,distance,perspective,near:3,pitch},position,pixelsPerUnit);
   if(clear(result))return {...result,exteriorClear:true};
   if(perspective>=.999)break;perspective=Math.min(1,perspective+.18);
  }
 }
 // An unexpected density provider must not reintroduce a negative near
 // plane or a parallel projection from below ground.
 return {...(result??base),perspective:1,near:3,exteriorClear:false};
}
export const CAVE_CAMERA_PREF='exostratum.caveCamera.v1';
// New players get the physical cave view. The old section remains an
// intentional comparison mode; diagnostics never overwrite a local choice.
export function interiorCameraPreference(search='',saved=null){
 const requested=new URLSearchParams(search).get('caveCamera');
 return requested==='interior'?true:requested==='cut'?false:saved!=='cut';
}

// Follow the actual free air along the chosen orbit instead of cutting a
// horizontal plane through every cave. Samples are near the tiny camera body,
// never a sphere of newly removed rock.
export function interiorAirDistance(world,target,axis,desired,density=sampleVolumeDensity){
 const direction=vnorm(axis),margin=3,step=3;
 if(density(world,target)>=0)return 0;
 let safe=0,blocked=null;
 for(let distance=step;distance<=desired;distance+=step){
  const at=vadd(target,vscale(direction,distance));
  if(density(world,at)>-margin){blocked=distance;break;}
  safe=distance;
 }
 if(blocked===null&&density(world,vadd(target,vscale(direction,desired)))<=-margin)return desired;
 let lo=safe,hi=blocked??desired;
 for(let i=0;i<5;i++){const m=(lo+hi)/2;if(density(world,vadd(target,vscale(direction,m)))<=-margin)lo=m;else hi=m;}
 return Math.max(.75,lo-.75);
}
// Camera collision contracts immediately before a real surface. It only
// eases outward after a tunnel opens up; the target never moves through rock.
// Perspective is real, with a wider lens when the ceiling limits distance.
export function makeVolumeInteriorCamera(world,actor,rig,{yaw=0,pitch=INTERIOR_PITCH,distance=125,width=1280,height=800,dt=16,revision=0,density=sampleVolumeDensity}={}){
 pitch=clamp(pitch,INTERIOR_MIN_PITCH,INTERIOR_MAX_PITCH);const desired=clamp(distance,28,185);
 // Looking at the ceiling does not push the camera eye down into the floor.
 // Orbit elevation follows positive pitch; negative pitch changes the optical
 // axis from the same safe shoulder. This preserves a usable view in tunnels.
 const eyePitch=clamp(pitch,MIN_EYE_PITCH,MAX_EYE_PITCH);
 const base=makePlanetCamera(actor.position,actor.frame,{yaw,pitch:eyePitch,distance:desired,width,height,perspective:1,near:.8,far:680,fov:92});
 const look=makePlanetCamera(actor.position,actor.frame,{yaw,pitch,distance:desired,width,height,perspective:1,near:.8,far:680,fov:92});
 const axis=vnorm(vsub(base.eye,base.target)),probe=rig.probe;
 if(!probe||probe.revision!==revision||Math.abs(probe.desired-desired)>1||vlength(vsub(probe.target,base.target))>1.3||vdot(probe.axis,axis)<.99985){
  rig.probe={revision,desired,target:[...base.target],axis:[...axis],limit:interiorAirDistance(world,base.target,axis,desired,density)};
 }
 let limit=rig.probe.limit;
 // A cached result cannot move the eye into rock between samples.
 if(density(world,vadd(base.target,vscale(axis,limit)))>-1)limit=interiorAirDistance(world,base.target,axis,limit,density);
 if(!Number.isFinite(rig.distance)||rig.distance>limit)rig.distance=limit;
 else rig.distance+=(limit-rig.distance)*(1-Math.exp(-clamp(dt,0,100)/130));
 const actual=Math.max(.65,rig.distance),eye=vadd(base.target,vscale(axis,actual));
 const tight=1-smooth(clamp((actual-20)/85,0,1)),fov=90+34*tight;
 return {...base,eye,view:look.view,up:look.up,pitch,eyePitch,distance:actual,scale:height/(2*Math.tan(fov*Math.PI/360)),near:Math.min(1.2,actual*.2),far:680,interior:true,clearance:limit,fov};
}

// A surface opening gradually changes the lens and framing before the
// camera passes beneath its roof. The eye cannot interpolate through rock:
// a true blocking surface retracts it along the same sight line.
export function blendVolumeInteriorCamera(world,outer,inner,amount,density=sampleVolumeDensity){
 const t=smooth(clamp(amount,0,1));if(t<=0)return outer;if(t>=1)return {...inner,interiorBlend:1};
 const mix=(a,b)=>a+(b-a)*t,mix3=(a,b)=>vadd(a,vscale(vsub(b,a),t));
 const target=mix3(outer.target,inner.target),candidate=mix3(outer.eye,inner.eye);
 const axis=vnorm(vsub(candidate,inner.target)),requested=vlength(vsub(candidate,inner.target));
 let eye=candidate,view=vnorm(mix3(outer.view,inner.view)),up=vnorm(mix3(outer.up,inner.up)),distance=mix(outer.distance,inner.distance);
 // The ray from the real actor's torso rules out an exterior camera
 // sitting behind a roof even if both endpoints happen to be empty.
 const clearance=interiorAirDistance(world,inner.target,axis,requested,density);
 if(clearance<requested-2){
  if(clearance<Math.max(3,inner.distance*.35))return {...inner,interiorBlend:amount};
  eye=vadd(inner.target,vscale(axis,clearance));view=vscale(axis,-1);
  const right=inner.right;up=vnorm([right[1]*view[2]-right[2]*view[1],right[2]*view[0]-right[0]*view[2],right[0]*view[1]-right[1]*view[0]]);
  distance=clearance;
 }
 const scale=distance*mix(outer.scale/outer.distance,inner.scale/inner.distance);
 return {...inner,eye,view,up,target,distance,scale,perspective:mix(outer.perspective??1,1),near:Math.min(mix(outer.near,inner.near),Math.max(.05,distance*.15)),far:mix(outer.far,inner.far),pitch:mix(outer.pitch,inner.pitch),interiorBlend:amount,clearance};
}
// The cursor targets the real first surface from the in-air camera, then
// the authoritative tool ray independently verifies the same face and reach.
// Roof, wall, floor and slopes use the identical path, no artificial cap.
export function pickInteriorRock(world,actor,camera,pointer,{reach=VOLUME_DIG_REACH}={}){
 if(!camera?.interior||!pointer)return null;
 const ray=planetScreenRay(camera,pointer.x,pointer.y),screenHit=raycastVolume(world,ray.origin,ray.direction,Math.min(900,Math.max(260,camera.distance+reach+100)));
 if(!screenHit)return null;
 const head=vadd(actor.position,vscale(actor.frame.up,16)),delta=vsub(screenHit.point,head),length=vlength(delta);
 if(length<3)return {...screenHit,fromPointer:true,reachable:false};
 const direction=vnorm(delta),actual=raycastVolume(world,head,direction,reach);
 if(!actual||vlength(vsub(screenHit.point,actual.point))>8)return {...screenHit,fromPointer:true,reachable:false};
 const {center,radius}=manualVolumeDigPlan(world,actual);
 const protectedRock=riftStructureProtected(world.riftFacility,center)||vlength(center)-radius<world.coreRadius+32||volumeTemperature(world,center)>VOLUME_MAX_DIG_HEAT;
 return {...actual,direction,fromPointer:true,reachable:!protectedRock&&vlength(vsub(center,actor.position))<=reach&&vlength(vsub(actual.point,actor.position))<=reach};
}
