import {makePlanetCamera} from '../shared/simulation/planet-camera.js';
import {vadd,vsub,vscale,vnorm,vlength,sampleVolumeDensity} from '../shared/simulation/planet-volume.js';
import {interiorAirDistance,INTERIOR_PITCH,INTERIOR_MIN_PITCH,INTERIOR_MAX_PITCH} from './volume-interior-camera.js';
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
// A real third-person camera: user owns yaw and pitch, collision can only
// retract the eye on the same orbit. The focal length never changes to
// compensate for the collision, so the entire world naturally magnifies
// when the camera approaches (rather than the near-180 degree fisheye).
export function makeVolumePhysicalDollyCamera(world,actor,rig,{yaw=0,pitch=INTERIOR_PITCH,distance=230,width=1280,height=800,dt=16,pixelsPerUnit=1.324815,density=sampleVolumeDensity}={}){
 const requestedPitch=clamp(pitch,INTERIOR_MIN_PITCH,INTERIOR_MAX_PITCH),eyePitch=clamp(requestedPitch,.05,Math.PI/3),desired=clamp(distance,75,360);
 const nominal=makePlanetCamera(actor.position,actor.frame,{yaw,pitch:eyePitch,distance:desired,width,height,perspective:1,near:1.5,far:680});
 const look=makePlanetCamera(actor.position,actor.frame,{yaw,pitch:requestedPitch,distance:desired,width,height,perspective:1});
 const at=h=>vadd(actor.position,vscale(actor.frame.up,h));let anchorHeight=rig.dollyAnchorHeight??15,anchor=at(anchorHeight),air=density(world,anchor);
 // The torso is normally an air point. On steep swept contacts use the
 // nearest legal part of the same collision capsule, never a new shoulder.
 if(air> -2){for(const h of [15,18,21,12,24,9]){const p=at(h),d=density(world,p);if(d<air){anchorHeight=h;anchor=p;air=d;}}}rig.dollyAnchorHeight=anchorHeight;
 const axis=vnorm(vsub(nominal.eye,nominal.target));let clearance=interiorAirDistance(world,anchor,axis,desired,density);
 // Peek along recent physical motion so a wide eye retracts before a
 // narrow bend, not just on the frame where it collides. This never changes
 // user yaw, pitch, focal length, actor position or the actual safe bound.
 while(clearance>0.15&&density(world,vadd(anchor,vscale(axis,clearance)))>-1)clearance*=.7;
 const frameDt=clamp(dt,0,100),last=rig.dollyLastPosition,delta=last?vsub(actor.position,last):[0,0,0],motion=vlength(delta);rig.dollyLastPosition=[...actor.position];
 let forecast=clearance;
 if(frameDt>0&&motion>.5&&motion<70&&clearance>20&&(rig.dollyDistance??clearance)>25){const lead=Math.min(48,motion*150/frameDt),direction=vscale(delta,1/motion),rayLimit=Math.min(desired,Math.max(32,(rig.dollyDistance??clearance)+20));
  for(const fraction of [.5,1]){const future=vadd(anchor,vscale(direction,lead*fraction));if(density(world,future)>-2)break;const ahead=interiorAirDistance(world,future,axis,rayLimit,density);if(ahead<rayLimit-1)forecast=Math.min(forecast,ahead+8);}
 }
 if(!Number.isFinite(rig.dollyDistance))rig.dollyDistance=Math.min(clearance,forecast);
 else if(rig.dollyDistance>clearance)rig.dollyDistance=clearance;
 else if(forecast<rig.dollyDistance)rig.dollyDistance-=Math.min((rig.dollyDistance-forecast)*(1-Math.exp(-frameDt/62)),frameDt*.9);
 else rig.dollyDistance+=Math.min((forecast-rig.dollyDistance)*(1-Math.exp(-frameDt/180)),frameDt*.50);
 const actual=Math.max(.08,Math.min(clearance,rig.dollyDistance)),eye=vadd(anchor,vscale(axis,actual));
 const scale=Math.max(1,desired*pixelsPerUnit),near=Math.max(.015,Math.min(1.5,actual*.2)),fov=2*Math.atan(height/(2*scale))*180/Math.PI;
 return {...nominal,yaw,pitch:requestedPitch,eyePitch,eye,view:look.view,up:look.up,right:look.right,target:nominal.target,distance:actual,scale,near,far:680,perspective:1,interior:true,physicalDolly:true,stableCave:true,clearance,forecastClearance:forecast,requestedYaw:yaw,shoulderOffset:0,nominalDistance:desired,fov,localAperture:null,interiorNearClear:density(world,eye)<-1};
}
