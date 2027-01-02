import {VOLUME_RADIUS,VOLUME_VOXEL,planetSurfaceRadius,volumeDepth,sampleVolumeDensity,volumeTemperature,vdot,vsub,vadd,vscale,vnorm,vlength} from './planet-volume.js';
import {planetTangentBasis,carryPlanetHeading} from './planet-camera.js';
export const VOLUME_PLAYER_RADIUS=9,VOLUME_PLAYER_HEIGHT=30,VOLUME_WALK_SPEED=245;
const GRAVITY=360,MAX_FALL=330,STEP=12,TERRAIN_STEP=16,clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export function volumeCanOccupy(world,feet,up=vnorm(feet),radius=VOLUME_PLAYER_RADIUS,height=VOLUME_PLAYER_HEIGHT){
 if(world.collideActor?.(feet))return false;
 const frame=planetTangentBasis(up),r=radius*.89;
 for(const z of [radius,height-radius]){
  const center=vadd(feet,vscale(up,z));
  if(sampleVolumeDensity(world,center)>0)return false;
  for(const axis of [frame.right,frame.forward,up])for(const sign of [-1,1])if(sampleVolumeDensity(world,vadd(center,vscale(axis,r*sign)))>0)return false;
 }
 return true;
}
// A blocked voxel capsule needs the physical rock normal, not a split of
// the input along arbitrary camera axes. Sample the same capsule at its
// attempted position and select a real wall whose outward tangent opposes
// the remaining movement. Keep the existing occupancy test and radius.
export function volumeTerrainSlideContact(world,feet,remaining){
 const up=vnorm(feet),frame=planetTangentBasis(up),r=VOLUME_PLAYER_RADIUS*.89,target=vadd(feet,remaining),samples=[];
 for(const z of [VOLUME_PLAYER_RADIUS,VOLUME_PLAYER_HEIGHT-VOLUME_PLAYER_RADIUS]){const c=vadd(target,vscale(up,z));samples.push(c);for(const axis of [frame.right,frame.forward,up])for(const sign of [-1,1])samples.push(vadd(c,vscale(axis,r*sign)));}
 let best=null,score=0;for(const p of samples){if(sampleVolumeDensity(world,p)<=0)continue;const e=2,n=vnorm([0,1,2].map(i=>{const a=[...p],b=[...p];a[i]-=e;b[i]+=e;return sampleVolumeDensity(world,a)-sampleVolumeDensity(world,b);})),horizontal=vsub(n,vscale(up,vdot(n,up)));if(vlength(horizontal)<.28)continue;const normal=vnorm(horizontal),inward=-vdot(remaining,normal);if(inward>score){best={normal};score=inward;}}
 return best;
}
function sweep(world,from,to){
 const d=vsub(to,from),steps=Math.max(1,Math.ceil(vlength(d)/4));let last=from;
 for(let i=1;i<=steps;i++){
  const p=vadd(from,vscale(d,i/steps));if(!volumeCanOccupy(world,p)){
   let lo=(i-1)/steps,hi=i/steps;
   for(let j=0;j<10;j++){const f=(lo+hi)/2;if(volumeCanOccupy(world,vadd(from,vscale(d,f))))lo=f;else hi=f;}
   return {position:vadd(from,vscale(d,lo)),blocked:true};
  }last=p;
 }
 return {position:last,blocked:false};
}
function groundProbe(world,p,range=18){
 const up=vnorm(p),res=sweep(world,p,vadd(p,vscale(up,-range)));
 return res.blocked?{position:res.position,grounded:true}:null;
}
export function orientVolumePlayer(player,direction){
 const up=player.frame.up;if(!Array.isArray(direction)||direction.length!==3||!direction.every(Number.isFinite))return player.facingWorld;
 const tangent=vsub(direction,vscale(up,vdot(direction,up)));if(vlength(tangent)>.001)player.facingWorld=vnorm(tangent);return player.facingWorld;
}
// A landing pad may later be occupied by the player's own factory. Search
// the closest walkable surface rather than respawning inside a structure.
// This also recovers old saves whose recorded surface feet became blocked.
export function volumeSafeSpawn(world,preferred=[0,0,1]){
 const center=vnorm(preferred),frame=planetTangentBasis(center),radius=world.radius??VOLUME_RADIUS;
 const rings=[0,16,32,48,64,96,128,160,224,320,480,640,960,1280,1920,2560,3840];
 for(const distance of rings){const sectors=distance===0?1:distance<=160?12:24,arc=distance/radius;
  for(let i=0;i<sectors;i++){const angle=i*Math.PI*2/sectors,radial=distance===0?center:vnorm(vadd(vscale(center,Math.cos(arc)),vscale(vadd(vscale(frame.right,Math.cos(angle)),vscale(frame.forward,Math.sin(angle))),Math.sin(arc))));const surface=planetSurfaceRadius(world,radial);
   for(const clearance of [4,20,36,52]){const candidate=vscale(radial,surface+clearance);if(!volumeCanOccupy(world,candidate))continue;const ground=groundProbe(world,candidate,clearance+32);if(!ground||volumeDepth(world,ground.position)>24||!volumeCanOccupy(world,ground.position))continue;return ground.position;}
  }
 }
 // Finite deterministic emergency fallback for a genuinely obstructed world.
 return vscale(center,planetSurfaceRadius(world,center)+3);
}
export function createVolumePlayer(world,raw={}){
 const valid=Array.isArray(raw?.position)&&raw.position.length===3&&raw.position.every(Number.isFinite)&&vlength(raw.position)>world.coreRadius+32,position=valid&&volumeCanOccupy(world,raw.position)?[...raw.position]:volumeSafeSpawn(world,valid&&volumeDepth(world,raw.position)<30?raw.position:[0,0,1]);
 let frame=planetTangentBasis(position,Array.isArray(raw.forward)&&raw.forward.length===3&&raw.forward.every(Number.isFinite)?raw.forward:null);
 const contact=groundProbe(world,position,25);
 const actor={position:contact?.position??position,frame,facingWorld:[...frame.forward],grounded:Boolean(contact),vertical:0,health:clamp(Number(raw.health)||100,1,100),heat:volumeTemperature(world,position),travel:Math.max(0,Number(raw.travel)||0)};
 orientVolumePlayer(actor,raw.facingWorld);return actor;
}
export function stepVolumePlayer(world,p,input,ms){
 const dt=clamp(Number(ms)||0,0,50)/1000;if(!dt)return 0;const wasGrounded=p.grounded;
 const x=clamp(Number(input?.x)||0,-1,1),y=clamp(Number(input?.y)||0,-1,1),len=Math.hypot(x,y),yaw=Number.isFinite(input?.yaw)?input.yaw:0,old=[...p.position],frame=p.frame;
 const c=Math.cos(yaw),s=Math.sin(yaw),right=vadd(vscale(frame.right,c),vscale(frame.forward,s)),forward=vadd(vscale(frame.forward,c),vscale(frame.right,-s));
 let position=p.position;
 if(len){
  const maxSpeed=(p.moveSpeed??VOLUME_WALK_SPEED)*clamp(Number.isFinite(input?.speedScale)?input.speedScale:1,.1,1)*(p.heat>120?clamp(1-(p.heat-120)/720,.3,1):1),distance=maxSpeed*dt;
  const move=vadd(vscale(right,x/len*distance),vscale(forward,y/len*distance));if(!input?.preserveFacing)orientVolumePlayer(p,move);const target=vadd(position,move),attempt=sweep(world,position,target);
  if(!attempt.blocked)position=attempt.position;
  else if(p.grounded){
   // Walk up true low ledges, never through an obstacle. Gravity settles the
   // feet again on the same density surface used for rendering.
   const limit=world.collideActor?.(target)?STEP:TERRAIN_STEP;let climbed=false;
   for(const height of limit===STEP?[STEP]:[STEP,limit]){const raised=sweep(world,position,vadd(position,vscale(frame.up,height)));if(raised.blocked)continue;const upper=sweep(world,raised.position,vadd(raised.position,move));if(!upper.blocked){position=groundProbe(world,upper.position,height+7)?.position??upper.position;climbed=true;break;}}
   // Under a close ceiling, lifting vertically in place can hit the roof
   // although the same full capsule fits along the rising passage. Try a
   // real swept diagonal step with the original horizontal displacement,
   // only for terrain and with solid support at the final point.
   if(!climbed&&limit===TERRAIN_STEP)for(const height of [4,8,12,16]){
    const upper=sweep(world,position,vadd(target,vscale(frame.up,height)));if(upper.blocked)continue;
    const support=groundProbe(world,upper.position,height+5);if(support&&vdot(vsub(support.position,position),frame.up)>-.1){position=support.position;climbed=true;break;}
   }
   if(!climbed)position=attempt.position;
  }else position=attempt.position;
  // A camera axis is not the normal of a spherical building footprint.
  // At a legal swept contact, spend only the unconsumed part of the movement
  // along its real tangent. A slight outward tolerance avoids numerical
  // adhesion on a curved boundary; never turn a head-on hit into free motion.
  let slid=false;
  if(attempt.blocked&&position===attempt.position){
   let remaining=vsub(move,vsub(position,old));
   for(let i=0;i<2;i++){
    const contact=world.collideActor?.contact?.(position)??(world.collideActor?.(vadd(position,remaining))?world.collideActor?.contact?.(position,9.4+vlength(remaining)):null)??volumeTerrainSlideContact(world,position,remaining),inward=contact?vdot(remaining,contact.normal):0;if(!contact||inward>=-.0001)break;slid=true;
    const up=vnorm(position),along=vsub(remaining,vscale(contact.normal,inward)),tangent=vsub(along,vscale(up,vdot(along,up))),length=vlength(tangent);if(length<.025)break;
    const displacement=vadd(tangent,vscale(contact.normal,Math.min(.12,length*.04))),before=position,next=sweep(world,position,vadd(position,displacement));
    // The tangential route may itself climb a small real terrain ledge.
    // Use the ordinary bounded step-up, still swept against the building.
    if(next.blocked&&p.grounded){const raised=sweep(world,before,vadd(before,vscale(up,STEP)));if(!raised.blocked){const upper=sweep(world,raised.position,vadd(raised.position,displacement));if(!upper.blocked){position=groundProbe(world,upper.position,STEP+7)?.position??upper.position;break;}}}
    position=next.position;if(!next.blocked)break;remaining=vsub(tangent,vsub(position,before));
   }
  }
  if(!slid&&attempt.blocked&&vlength(vsub(position,old))<distance*.2){
   const a=sweep(world,position,vadd(position,vscale(right,x/len*distance))),b=sweep(world,a.position,vadd(a.position,vscale(forward,y/len*distance)));position=b.position;
  }
 }
 // The local down vector is always radial: movement stays continuous when
 // walking around a sphere, on cave ceilings only if the geometry supports it.
 p.jumpCooldown=Math.max(0,(p.jumpCooldown??0)-ms);
 if(input?.jump&&p.grounded&&!p.jumpCooldown){p.vertical=180;p.grounded=false;p.jumpCooldown=520;}
 p.vertical=Math.max(-MAX_FALL,p.vertical-GRAVITY*dt);
 const up=vnorm(position),fall=sweep(world,position,vadd(position,vscale(up,p.vertical*dt)));
 position=fall.position;p.grounded=fall.blocked&&p.vertical<=0;
 if(p.grounded||fall.blocked&&p.vertical>0)p.vertical=0;
 else if(p.vertical<0){const support=groundProbe(world,position,3);if(support){position=support.position;p.vertical=0;p.grounded=true;}}
 // A sealed suit can wade, but without a swimming system it cannot
 // advance deeper into a flooded passage beyond the safe wading depth.
 // An actor caught by a rising basin can always retreat or move sideways.
 if(len&&input?.waterDepthAt){const from=input.waterDepthAt(old),to=input.waterDepthAt(position);if(to>9&&to>from+.12){position=old;p.vertical=0;p.grounded=wasGrounded;}}
 const facingFrame=planetTangentBasis(frame.up,p.facingWorld??frame.forward);p.position=position;p.frame=carryPlanetHeading(frame,position);p.facingWorld=carryPlanetHeading(facingFrame,position).forward;p.heat=volumeTemperature(world,position);
 if(p.heat>170)p.health=Math.max(0,p.health-(p.heat-170)*dt*.022);
 const travel=vlength(vsub(position,old));p.travel+=travel;return travel;
}
export const serializeVolumePlayer=p=>({position:[...p.position],forward:[...p.frame.forward],facingWorld:[...(p.facingWorld??p.frame.forward)],health:p.health,travel:p.travel});
