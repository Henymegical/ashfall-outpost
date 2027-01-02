import {makePlanetCamera} from '../shared/simulation/planet-camera.js';
import {vadd,vsub,vscale,vnorm,vlength,sampleVolumeDensity,createVolumeSharedDensitySampler} from '../shared/simulation/planet-volume.js';
import {interiorAirDistance,INTERIOR_PITCH,INTERIOR_MIN_PITCH,INTERIOR_MAX_PITCH} from './volume-interior-camera.js';
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
// A conservative wider corridor around a long camera orbit avoids extending
// the eye through a narrow sliver that closes with only a few degrees of yaw.
// It is predictive only; the original direct clearance remains the hard limit.
function guardedOrbitClearance(world,target,axis,desired,density){
 const direction=vnorm(axis),step=3,need=d=>Math.min(12,.25+d*.35,3.2+d*.085);
 if(density(world,target)>=0)return 0;let safe=0,blocked=null;
 for(let d=step;d<=desired;d+=step){if(density(world,vadd(target,vscale(direction,d)))> -need(d)){blocked=d;break;}safe=d;}
 if(blocked===null&&density(world,vadd(target,vscale(direction,desired)))<=-need(desired))return desired;
 let lo=safe,hi=blocked??desired;for(let i=0;i<5;i++){const m=(lo+hi)*.5;if(density(world,vadd(target,vscale(direction,m)))<=-need(m))lo=m;else hi=m;}
 return Math.max(.75,lo-.75);
}
const wrapAngle=a=>Math.atan2(Math.sin(a),Math.cos(a));
// A real third-person camera: user owns yaw and pitch, collision can only
// retract the eye on the same orbit. The normal focal length stays fixed;
// only an unavoidable hard contraction can briefly widen the entire lens,
// bounded to 125 degrees rather than an extreme fisheye.
export function makeVolumePhysicalDollyCamera(world,actor,rig,{yaw=0,pitch=INTERIOR_PITCH,distance=230,width=1280,height=800,dt=16,pixelsPerUnit=1.324815,density=sampleVolumeDensity}={}){
 const requestedPitch=clamp(pitch,INTERIOR_MIN_PITCH,INTERIOR_MAX_PITCH),eyePitch=requestedPitch,desired=clamp(distance,75,360);
 if(density===sampleVolumeDensity&&world?.edits){if(rig.dollySamplerWorld!==world){rig.dollySamplerWorld=world;rig.dollySampler=createVolumeSharedDensitySampler(world,4096);}density=(_world,p)=>rig.dollySampler(p);}
 const nominal=makePlanetCamera(actor.position,actor.frame,{yaw,pitch:eyePitch,distance:desired,width,height,perspective:1,near:1.5,far:680});
 const at=h=>vadd(actor.position,vscale(actor.frame.up,h));let anchorHeight=rig.dollyAnchorHeight??15,anchor=at(anchorHeight),air=density(world,anchor);
 // The torso is normally an air point. On steep swept contacts use the
 // nearest legal part of the same collision capsule, never a new shoulder.
 if(air> -2){for(const h of [15,18,21,12,24,9]){const p=at(h),d=density(world,p);if(d<air){anchorHeight=h;anchor=p;air=d;}}}rig.dollyAnchorHeight=anchorHeight;
 // The physical orbit and optical direction must be the same ray. An
 // independently clamped eye angle left the avatar off-screen when looking up.
 const axis=vnorm(vsub(nominal.eye,nominal.target));let clearance=interiorAirDistance(world,anchor,axis,desired,density);
 // Peek along recent physical motion so a wide eye retracts before a
 // narrow bend, not just on the frame where it collides. This never changes
 // user yaw, pitch, focal length, actor position or the actual safe bound.
 while(clearance>0.15&&density(world,vadd(anchor,vscale(axis,clearance)))>-1)clearance*=.7;
 const frameDt=clamp(dt,0,100),last=rig.dollyLastPosition,delta=last?vsub(actor.position,last):[0,0,0],motion=vlength(delta),oldDistance=rig.dollyDistance,wasTracking=Number.isFinite(oldDistance);
 const angleYaw=wasTracking&&Number.isFinite(rig.dollyLastYaw)?wrapAngle(yaw-rig.dollyLastYaw):0,anglePitch=wasTracking&&Number.isFinite(rig.dollyLastPitch)?eyePitch-rig.dollyLastPitch:0;
 rig.dollyLastPosition=[...actor.position];rig.dollyLastYaw=yaw;rig.dollyLastPitch=eyePitch;
 let forecast=Math.min(clearance,guardedOrbitClearance(world,anchor,axis,desired,density));
 const moving=frameDt>0&&motion>.5&&motion<70,turning=frameDt>0&&Math.abs(angleYaw)+Math.abs(anglePitch)>.009;
 if(wasTracking&&(moving||turning)&&clearance>15&&oldDistance>12){
  const direction=moving?vscale(delta,1/motion):[0,0,0],rayLimit=Math.min(desired,Math.max(32,oldDistance+22));
  for(const ms of [75,150]){
   const lead=moving?Math.min(70,motion*ms/frameDt):0,future=vadd(anchor,vscale(direction,lead)),at=density(world,future)<-2?future:anchor;
   const predictYaw=yaw+clamp(angleYaw*ms/frameDt,-.58,.58),predictPitch=clamp(eyePitch+clamp(anglePitch*ms/frameDt,-.40,.40),INTERIOR_MIN_PITCH,INTERIOR_MAX_PITCH);
   const preview=makePlanetCamera(actor.position,actor.frame,{yaw:predictYaw,pitch:predictPitch,distance:rayLimit}),previewAxis=vnorm(vsub(preview.eye,preview.target));
   const ahead=guardedOrbitClearance(world,at,previewAxis,rayLimit,density);if(ahead<rayLimit-1)forecast=Math.min(forecast,ahead+6);
  }
 }
 if(!wasTracking)rig.dollyDistance=Math.min(clearance,forecast);
 else if(rig.dollyDistance>clearance)rig.dollyDistance=clearance;
 else if(forecast<rig.dollyDistance)rig.dollyDistance-=Math.min((rig.dollyDistance-forecast)*(1-Math.exp(-frameDt/52)),frameDt*1.1);
 else rig.dollyDistance+=Math.min((forecast-rig.dollyDistance)*(1-Math.exp(-frameDt/180)),Math.max(1,rig.dollyDistance)*(Math.exp(frameDt/240)-1),frameDt*.50);
 const actual=Math.max(.08,Math.min(clearance,rig.dollyDistance)),eye=vadd(anchor,vscale(axis,actual));
 const nominalFocal=Math.max(1,desired*pixelsPerUnit),minFocal=Math.min(nominalFocal,height/(2*Math.tan(125*Math.PI/360)));
 let focal=wasTracking&&Number.isFinite(rig.dollyFocal)&&rig.dollyNominalFocal>0?clamp(rig.dollyFocal*nominalFocal/rig.dollyNominalFocal,minFocal,nominalFocal):nominalFocal;
 // If the collision still requires immediate retraction, briefly widen the
 // whole world lens. Never resize the player independently or change view.
 if(wasTracking&&rig.dollyLastActual>0&&actual<rig.dollyLastActual*.82)focal=Math.max(minFocal,Math.min(focal,focal*actual/(rig.dollyLastActual*.82)));
 else focal=Math.min(nominalFocal,focal+(nominalFocal-focal)*(1-Math.exp(-frameDt/190)));
 rig.dollyFocal=focal;rig.dollyNominalFocal=nominalFocal;rig.dollyLastActual=actual;
 const scale=Math.max(1,focal),near=Math.max(.015,Math.min(1.5,actual*.2)),fov=2*Math.atan(height/(2*scale))*180/Math.PI;
 return {...nominal,yaw,pitch:requestedPitch,eyePitch,eye,target:anchor,distance:actual,scale,near,far:680,perspective:1,interior:true,physicalDolly:true,stableCave:true,clearance,forecastClearance:forecast,requestedYaw:yaw,shoulderOffset:0,nominalDistance:desired,fov,localAperture:null,interiorNearClear:density(world,eye)<-1};
}
