import {makePlanetCamera,planetScreenRay} from '../shared/simulation/planet-camera.js';
import {vadd,vsub,vscale,vnorm,vlength,vdot,sampleVolumeDensity,createVolumeClearanceSampler,VOLUME_DIG_REACH,VOLUME_MAX_DIG_HEAT,volumeTemperature,manualVolumeDigPlan,planetSurfaceRadius} from '../shared/simulation/planet-volume.js';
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
 const radial=vnorm(base.eye),natural=planetSurfaceRadius(world,radial),startRadius=Math.max(vlength(base.eye),natural+8);
 // The lens depends on the requested continuous pitch, never on a discrete
 // collision retry. A near corner touching terrain should not jump the
 // perspective by .18, nor suddenly force an entirely different projection.
 const sample=createVolumeClearanceSampler(world,density),requestedPitch=base.pitch??Math.asin(clamp(vdot(vnorm(base.target),vscale(base.view,-1)),-1,1)),low=1-smooth(clamp((requestedPitch-.12)/.47,0,1)),perspective=Math.max(base.perspective??1,.16+.84*low);
 const candidate=lift=>{
  const eye=vscale(radial,startRadius+lift),view=vnorm(vsub(base.target,eye)),right=vnorm(vsub(base.right,vscale(view,vdot(base.right,view)))),up=vnorm(cross(right,view)),distance=vlength(vsub(eye,base.target)),pitch=Math.asin(clamp(vdot(vnorm(base.target),vscale(view,-1)),-1,1));
  return stabilizeVolumeCameraScale({...base,eye,view,right,up,distance,perspective,near:3,pitch},position,pixelsPerUnit);
 };
 const clear=c=>{
  if(sample(c.eye)>-4)return false;
  for(const x of [0,c.width/2,c.width])for(const y of [0,c.height/2,c.height]){
   const ray=planetScreenRay(c,x,y),near=vadd(ray.origin,vscale(ray.direction,c.near/Math.max(.001,vdot(ray.direction,c.view))));if(sample(near)>-3)return false;
  }
  return true;
 };
 let result=candidate(0);if(clear(result))return {...result,exteriorClear:true};
 // Move the eye vertically only as far as required with the same lens.
 // Bracket and refine the safe lift; eight-unit search steps are not
 // exposed to the player. Keep exact target and physical actor scale.
 let lo=0,hi=8;
 while(hi<=512){result=candidate(hi);if(clear(result)){for(let i=0;i<10;i++){const middle=(lo+hi)*.5,c=candidate(middle);if(clear(c)){hi=middle;result=c;}else lo=middle;}return {...result,exteriorClear:true};}lo=hi;hi*=2;}
 return {...result,exteriorClear:false};
}
// A close wall can leave the eye in air while the very wide lens places
// the near-plane corners inside solid rock. Check the real rays after the
// physical scale has been stabilized; increase perspective for transitional
// hybrid views, then shorten the near plane without changing actor scale.
export function safeVolumeInteriorLens(world,camera,position,pixelsPerUnit,density=sampleVolumeDensity){
 const sample=createVolumeClearanceSampler(world,density),clear=c=>{
  if(sample(c.eye)>-1)return false;
  for(const x of [0,c.width/2,c.width])for(const y of [0,c.height/2,c.height]){
   const ray=planetScreenRay(c,x,y),p=vadd(ray.origin,vscale(ray.direction,c.near/Math.max(.001,vdot(ray.direction,c.view))));if(sample(p)>-.25)return false;
  }
  return true;
 };
 let c=camera;
 if(clear(c))return {...c,interiorNearClear:true};
 if((c.perspective??1)<.999)c=stabilizeVolumeCameraScale({...c,perspective:1},position,pixelsPerUnit);
 // Near corners are now at most about one world unit from the safe eye.
 const bounded=Math.min(c.near,c.scale/Math.hypot(c.width*.5,c.height*.5));
 c={...c,near:Math.max(.002,bounded)};
 for(let i=0;i<8;i++){if(clear(c))return {...c,interiorNearClear:true};if(c.near<=.002)break;c={...c,near:Math.max(.002,c.near*.5)};}
 return {...c,interiorNearClear:false};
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
 const direction=vnorm(axis),margin=3,step=3,required=d=>Math.min(margin,.25+d*.35),sample=createVolumeClearanceSampler(world,density);
 if(sample(target)>=0)return 0;
 let safe=0,blocked=null;
 for(let distance=step;distance<=desired;distance+=step){
  const at=vadd(target,vscale(direction,distance));
  if(sample(at)>-required(distance)){blocked=distance;break;}
  safe=distance;
 }
 if(blocked===null&&sample(vadd(target,vscale(direction,desired)))<=-margin)return desired;
 let lo=safe,hi=blocked??desired;
 for(let i=0;i<5;i++){const m=(lo+hi)/2;if(sample(vadd(target,vscale(direction,m)))<=-required(m))lo=m;else hi=m;}
 return Math.max(.75,lo-.75);
}
// A camera squeezed against a wall at five metres cannot keep the same
// world scale without an almost 180-degree lens. Prefer the nearest open
// shoulder around the same actor instead of producing radial stretching.
// Re-evaluate only after real movement, rotation or a terrain revision.
export function chooseInteriorShoulder(world,actor,rig,yaw,eyePitch,desired,dt,revision,density=sampleVolumeDensity){
 const old=rig.shoulderProbe,target=vadd(actor.position,vscale(actor.frame.up,15));
 const angleDelta=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
 // The collision capsule can legally be very close to a wall. Use a
 // nearby free point *within the same body* to probe the camera's route.
 // The look target remains the original torso and does not change size.
 let anchor=target,air=density(world,target);
 if(air>-3)for(const h of [18,21,24,27,12,9]){
  const p=vadd(actor.position,vscale(actor.frame.up,h)),d=density(world,p);if(d<air){air=d;anchor=p;}
 }
 // Anticipate a few metres of actual displacement rather than waiting until
 // the current shoulder has already entered the next bend. Ignore a predicted
 // anchor which is itself blocked (the actor may stop or turn at the wall).
 const priorAnchor=rig.lastShoulderAnchor;rig.lastShoulderAnchor=[...anchor];
 const deltaAnchor=priorAnchor?vsub(anchor,priorAnchor):[0,0,0],motion=vlength(deltaAnchor),ahead=motion>.05?vadd(anchor,vscale(deltaAnchor,Math.min(14/motion,100/Math.max(8,dt)))):anchor;
 const predict=motion>.05&&density(world,ahead)<-3;
 const axisFor=(offset,pitch)=>{const base=makePlanetCamera(actor.position,actor.frame,{yaw:yaw+offset,pitch,distance:desired});return vsub(base.eye,base.target);};
 const clearance=(offset,pitch,anticipate=false)=>{const axis=axisFor(offset,pitch),now=interiorAirDistance(world,anchor,axis,desired,density);return anticipate&&predict?Math.min(now,interiorAirDistance(world,ahead,axis,desired,density)):now;};
 if(!old||old.revision!==revision||vlength(vsub(old.target,target))>4||vlength(vsub(old.anchor,anchor))>3||Math.abs(angleDelta(yaw,old.yaw))>.075||Math.abs(eyePitch-old.pitch)>.05||Math.abs(desired-old.desired)>3){
  const direct=clearance(0,eyePitch,true),threshold=Math.min(48,desired*.66);let offset=0,selectedPitch=eyePitch,best=direct;
  // Retain a still-clear shoulder instead of recalculating the cheapest
  // opposite side on every small step. Direct requested view wins only
  // once it has enough room again; explicit yaw still changes the orbit.
  const priorOffset=old?.offset??0,priorPitch=old?.selectedPitch??eyePitch,priorClear=old?clearance(priorOffset,priorPitch,true):0;
  if(old&&Math.abs(priorOffset)+Math.abs(priorPitch-eyePitch)>.03&&direct<threshold&&priorClear>=Math.min(25,threshold*.6)){
   offset=priorOffset;selectedPitch=priorPitch;best=priorClear;
  }else if(direct<Math.min(28,threshold*.72)){
   const sign=(old?.offset??0)<0?-1:1,angles=[0,sign*Math.PI/12,-sign*Math.PI/12,sign*Math.PI/6,-sign*Math.PI/6,sign*Math.PI/3,-sign*Math.PI/3,sign*Math.PI/2,-sign*Math.PI/2,sign*2*Math.PI/3,-sign*2*Math.PI/3,Math.PI];
   // A narrow horizontal tunnel may have no safe route with the nominal
   // elevated shoulder. Both yaw AND eye height can yield a real opening.
   const pitches=[eyePitch,Math.PI/12,.05,Math.PI/3].filter((v,i,a)=>a.findIndex(x=>Math.abs(x-v)<.04)===i),options=[];
   for(const p of pitches)for(const a of angles)if(a||Math.abs(p-eyePitch)>.03)options.push({a,p,cost:Math.abs(a)+Math.abs(p-eyePitch)*1.25});
   options.sort((a,b)=>a.cost-b.cost);
   for(const {a,p} of options){const n=clearance(a,p,true);if(n>best+3){best=n;offset=a;selectedPitch=p;}if(n>=threshold){best=n;offset=a;selectedPitch=p;break;}}
   if(best<direct+12){offset=0;selectedPitch=eyePitch;}
  }
  rig.shoulderProbe={target,anchor,yaw,pitch:eyePitch,desired,revision,offset,selectedPitch,direct,best};
 }
 const wanted=rig.shoulderProbe.offset,preferredPitch=rig.shoulderProbe.selectedPitch,prior=rig.shoulderOffset;
 if(!Number.isFinite(prior)){rig.shoulderOffset=wanted;rig.shoulderPitch=preferredPitch;}
 else {const delta=angleDelta(wanted,prior),near=clearance(prior,rig.shoulderPitch??eyePitch),k=1-Math.exp(-clamp(dt,0,100)/(near<15?62:112)),limit=clamp(dt,0,40)*.011;
  rig.shoulderOffset=prior+clamp(delta*k,-limit,limit);rig.shoulderPitch=(rig.shoulderPitch??eyePitch)+clamp((preferredPitch-(rig.shoulderPitch??eyePitch))*k,-limit*.65,limit*.65);
  if(Math.abs(delta)<.008)rig.shoulderOffset=wanted;if(Math.abs(preferredPitch-rig.shoulderPitch)<.008)rig.shoulderPitch=preferredPitch;
  // In a sudden obstruction there may be no continuous safe eye route.
  // Prefer a small nearby correction over an extreme lens or a hard 180°
  // flip. Search at most 30° in yaw/pitch, then use a farther safe shoulder
  // only if all nearby alternatives are physically blocked.
  if(clearance(rig.shoulderOffset,rig.shoulderPitch)<12){
   let best=12,choice=null;const angles=[0,Math.PI/12,-Math.PI/12,Math.PI/6,-Math.PI/6],pitches=[0,Math.PI/12,-Math.PI/12];
   for(const a of angles)for(const p of pitches){const pitch=clamp(rig.shoulderPitch+p,.05,Math.PI/3),n=clearance(rig.shoulderOffset+a,pitch);if(n>best){best=n;choice={offset:rig.shoulderOffset+a,pitch};}}
   if(choice){rig.shoulderOffset=choice.offset;rig.shoulderPitch=choice.pitch;}
   else if(clearance(wanted,preferredPitch)>24){rig.shoulderOffset=wanted;rig.shoulderPitch=preferredPitch;}
  }
 }
 // A distant safe shoulder is not a license to rotate the entire view in
 // a single frame. Collision contracts the eye toward its safe anchor
 // during the bounded angular transition, then extends it into free air.
 return {yaw:yaw+rig.shoulderOffset,pitch:rig.shoulderPitch,anchor};
}

// Camera collision contracts immediately before a real surface. It only
// eases outward after a tunnel opens up; the target never moves through rock.
// Perspective is real, with a wider lens when the ceiling limits distance.
export function makeVolumeInteriorCamera(world,actor,rig,{yaw=0,pitch=INTERIOR_PITCH,distance=125,width=1280,height=800,dt=16,revision=0,density=sampleVolumeDensity,avoidTight=false}={}){
 pitch=clamp(pitch,INTERIOR_MIN_PITCH,INTERIOR_MAX_PITCH);const desired=clamp(distance,28,185);
 // Looking at the ceiling does not push the camera eye down into the floor.
 // Orbit elevation follows positive pitch; negative pitch changes the optical
 // axis from the same safe shoulder. This preserves a usable view in tunnels.
 const requestedEyePitch=clamp(pitch,MIN_EYE_PITCH,MAX_EYE_PITCH),requestedYaw=yaw;
 const shoulder=avoidTight?chooseInteriorShoulder(world,actor,rig,yaw,requestedEyePitch,desired,dt,revision,density):null,eyePitch=shoulder?.pitch??requestedEyePitch;if(shoulder)yaw=shoulder.yaw;
 const base=makePlanetCamera(actor.position,actor.frame,{yaw,pitch:eyePitch,distance:desired,width,height,perspective:1,near:.8,far:680,fov:92});
 const anchor=shoulder?.anchor??base.target,axis=vnorm(vsub(base.eye,base.target)),probe=rig.probe;
 if(!probe||probe.revision!==revision||Math.abs(probe.desired-desired)>1||vlength(vsub(probe.target,anchor))>1.3||vdot(probe.axis,axis)<.99985){
  rig.probe={revision,desired,target:[...anchor],axis:[...axis],limit:interiorAirDistance(world,anchor,axis,desired,density)};
 }
 let limit=rig.probe.limit;
 // A cached result cannot move the eye into rock between samples.
 if(density(world,vadd(anchor,vscale(axis,limit)))>-1)limit=interiorAirDistance(world,anchor,axis,limit,density);
 if(!Number.isFinite(rig.distance)||rig.distance>limit)rig.distance=limit;
 else {if(avoidTight&&limit>=38&&rig.distance<28)rig.distance=Math.min(limit,38);rig.distance+=(limit-rig.distance)*(1-Math.exp(-clamp(dt,0,100)/130));}
 const actual=Math.max(.65,rig.distance),eye=vadd(anchor,vscale(axis,actual));
 const actualAimPitch=Math.asin(clamp(vdot(vnorm(vsub(eye,base.target)),actor.frame.up),-1,1));
 // The safe eye anchor can move up the capsule by several metres at a bend.
 // Do not turn that positional correction into an abrupt vertical view snap.
 // Keep the eye physically safe immediately, but ease the optical axis.
 if(!Number.isFinite(rig.aimPitch)||!avoidTight)rig.aimPitch=actualAimPitch;
 else {const delta=actualAimPitch-rig.aimPitch,limit=clamp(dt,0,40)*.007;rig.aimPitch+=clamp(delta*(1-Math.exp(-clamp(dt,0,100)/85)),-limit,limit);if(Math.abs(delta)<.004)rig.aimPitch=actualAimPitch;}
 const lookPitch=rig.aimPitch+pitch-requestedEyePitch,look=makePlanetCamera(actor.position,actor.frame,{yaw,pitch:lookPitch,distance:desired,width,height});
 const tight=1-smooth(clamp((actual-20)/85,0,1)),fov=90+34*tight;
 return {...base,eye,view:look.view,up:look.up,pitch:lookPitch,eyePitch,distance:actual,scale:height/(2*Math.tan(fov*Math.PI/360)),near:Math.min(1.2,actual*.2),far:680,interior:true,clearance:limit,fov,requestedYaw,shoulderOffset:yaw-requestedYaw};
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
