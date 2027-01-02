import {makePlanetCamera} from '../shared/simulation/planet-camera.js';
import {vadd,vsub,vscale,vnorm,sampleVolumeDensity,vdot} from '../shared/simulation/planet-volume.js';
import {interiorAirDistance,INTERIOR_PITCH,INTERIOR_MIN_PITCH,INTERIOR_MAX_PITCH} from './volume-interior-camera.js';
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
// A user-controlled optical orbit. Neither movement nor collision chooses
// a new yaw/pitch. In a cramped tunnel a short, local reveal of obstruction
// replaces the extremely wide lens and sudden automatic shoulder rotation.
export function makeVolumeStableCaveCamera(world,actor,rig,{yaw=0,pitch=INTERIOR_PITCH,distance=125,width=1280,height=800,dt=16,density=sampleVolumeDensity}={}){
 const requestedPitch=clamp(pitch,INTERIOR_MIN_PITCH,INTERIOR_MAX_PITCH),eyePitch=clamp(requestedPitch,.05,Math.PI/3),desired=clamp(distance,60,185);
 const nominal=makePlanetCamera(actor.position,actor.frame,{yaw,pitch:eyePitch,distance:desired,width,height,perspective:.55,near:1.5,far:420}),target=nominal.target,axis=vnorm(vsub(nominal.eye,target));
 const clearance=interiorAirDistance(world,target,axis,desired,density),minimum=Math.min(desired,85),chosen=Math.max(minimum,clearance);
 // The chosen angle is independent of where the rock lies. Restrict changes
 // to distance, using the bounded hybrid optical projection for all frames.
 if(!Number.isFinite(rig.stableDistance))rig.stableDistance=chosen;else rig.stableDistance+=(chosen-rig.stableDistance)*(1-Math.exp(-clamp(dt,0,100)/120));
 const actual=clamp(rig.stableDistance,minimum,desired),eye=vadd(target,vscale(axis,actual)),look=makePlanetCamera(actor.position,actor.frame,{yaw,pitch:requestedPitch,distance:desired,width,height});
 const blocked=clearance<actual-2||density(world,eye)>-2;rig.apertureRadius=blocked?42:Math.max(0,(rig.apertureRadius??0)-clamp(dt,0,100)*.18);const apertureRadius=rig.apertureRadius;
 return {...nominal,yaw,pitch:requestedPitch,eyePitch,eye,view:look.view,up:look.up,right:look.right,distance:actual,near:1.5,far:420,interior:true,stableCave:true,clearance,requestedYaw:yaw,shoulderOffset:0,localAperture:{center:target,axis,radius:apertureRadius,length:actual+2},interiorNearClear:!blocked};
}
