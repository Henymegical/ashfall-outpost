import {vadd,vsub,vscale,vnorm,vlength,vdot} from './planet-volume.js';
import {createVolumePlayer,stepVolumePlayer,volumeCanOccupy} from './planet-volume-player.js';

// A deep territorial creature commits its heading when the visible windup
// begins. Ordinary movement may find an alternate route around a rock; this
// particular encounter deliberately does not. The same fictional locomotion
// is used by authority and the local telegraph preview.
export const caveLockedChargeRadius=profile=>(profile.radius??12)+10;
export const caveLockedChargeTravel=profile=>Math.max(0,(profile.chargeSpeed??0)*(profile.chargeTime??0)/1000);
export function caveLockedChargeStep(world,actor,aim,dt,profile){
 const old=[...actor.position],up=actor.frame.up,d=vsub(aim,vscale(up,vdot(aim,up))),length=vlength(d),duration=Math.max(0,Math.min(50,Number(dt)||0));
 if(length<.001||!duration)return {old,point:old,travel:0,blocked:length<.001,direction:actor.frame.forward};
 const heading=vscale(d,1/length);actor.moveSpeed=profile.chargeSpeed;
 stepVolumePlayer(world,actor,{x:vdot(heading,actor.frame.right),y:vdot(heading,actor.frame.forward)},duration);
 const delta=vsub(actor.position,old),travel=vlength(delta),progress=vdot(delta,heading),expected=profile.chargeSpeed*duration/1000;
 // A short final tick is not a collision. If a body slides along a ledge
 // rather than advancing along its declared direction, stop the rush.
 const blocked=progress<Math.min(1.25,expected*.20)||progress<expected*.42&&travel>expected*.45;
 return {old,point:[...actor.position],travel,blocked,direction:travel>.3?vnorm(delta):heading};
}
export function caveLockedChargeRecovery(profile,wall=false){
 const recovery=wall?(profile.wallRecover??profile.recover):(profile.recover??1000),exposure=wall?(profile.wallExpose??profile.expose):(profile.expose??recovery);
 return {recovery:Math.max(0,recovery??1000),exposure:Math.max(0,Math.min(recovery??1000,exposure??recovery??1000))};
}
// One bounded local prediction while the creature braces. No movement or
// terrain changes are written to the game; invalid snapshots fail closed.
export function previewCaveLockedCharge(world,position,aim,profile){
 if(!Array.isArray(position)||position.length!==3||!position.every(Number.isFinite)||!Array.isArray(aim)||aim.length!==3||!aim.every(Number.isFinite)||!volumeCanOccupy(world,position))return null;
 const actor=createVolumePlayer(world,{position,forward:aim});if(vlength(vsub(actor.position,position))>8)return null;
 const points=[[...actor.position]],duration=Math.max(0,Math.min(800,profile.chargeTime??0));let remaining=duration,wall=false,travel=0;
 while(remaining>0){const dt=Math.min(50,remaining),step=caveLockedChargeStep(world,actor,aim,dt,profile);remaining-=dt;travel+=step.travel;points.push(step.point);if(step.blocked){wall=true;break;}}
 return {points,wall,travel,radius:caveLockedChargeRadius(profile)};
}
