import {makePlanetCamera} from '../shared/simulation/planet-camera.js';
import {vadd,vsub,vscale,vnorm,sampleVolumeDensity} from '../shared/simulation/planet-volume.js';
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
 // Preserve physical clearance immediately. Recovery is eased; no lens or
 // orbit correction is introduced by this collision restriction.
 while(clearance>0.15&&density(world,vadd(anchor,vscale(axis,clearance)))>-1)clearance*=.7;
 if(!Number.isFinite(rig.dollyDistance)||rig.dollyDistance>clearance)rig.dollyDistance=clearance;
 else rig.dollyDistance+=(clearance-rig.dollyDistance)*(1-Math.exp(-clamp(dt,0,100)/180));
 const actual=Math.max(.08,Math.min(clearance,rig.dollyDistance)),eye=vadd(anchor,vscale(axis,actual));
 const scale=Math.max(1,desired*pixelsPerUnit),near=Math.max(.015,Math.min(1.5,actual*.2)),fov=2*Math.atan(height/(2*scale))*180/Math.PI;
 return {...nominal,yaw,pitch:requestedPitch,eyePitch,eye,view:look.view,up:look.up,right:look.right,target:nominal.target,distance:actual,scale,near,far:680,perspective:1,interior:true,physicalDolly:true,stableCave:true,clearance,requestedYaw:yaw,shoulderOffset:0,nominalDistance:desired,fov,localAperture:null,interiorNearClear:density(world,eye)<-1};
}
