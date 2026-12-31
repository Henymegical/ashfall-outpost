import {vadd,vsub,vscale,vlength} from '../shared/simulation/planet-volume.js';
// Continuous render clock over the fixed authoritative 50 ms simulation.
// Reconciliation corrects only the visual displacement, not input cadence.
export function createVolumeMotion(position){return {previous:[...position],visual:[...position],correction:[0,0,0],speed:0,walkPhase:0,gait:0};}
export function volumeMotionRebase(m,position,veryFirst=false){
 if(veryFirst||vlength(vsub(m.visual,position))>140){m.previous=[...position];m.visual=[...position];m.correction=[0,0,0];m.speed=0;m.gait=0;return;}
 m.previous=[...position];m.correction=vsub(m.visual,position);
}
export function volumeMotionTick(m,from){m.previous=[...from];}
export function renderVolumeMotion(m,position,fraction,dt,intent){
 const blend=Math.max(0,Math.min(1,fraction)),previous=m.visual;
 m.correction=vscale(m.correction,Math.exp(-dt/105));
 m.visual=vadd(vadd(m.previous,vscale(vsub(position,m.previous),blend)),m.correction);
 const distance=vlength(vsub(m.visual,previous)),speed=distance*1000/Math.max(1,dt);
 m.speed+=(Math.min(330,speed)-m.speed)*(1-Math.exp(-dt/75));
 const target=intent?Math.min(1,m.speed/95):0;
 m.gait+=(target-m.gait)*(1-Math.exp(-dt/(intent?55:95)));
 if(intent&&distance<30)m.walkPhase+=distance*Math.PI*2/112;
 return {position:m.visual,travel:distance,gait:m.gait,phase:m.walkPhase,speed:m.speed,moving:m.gait>.035};
}
