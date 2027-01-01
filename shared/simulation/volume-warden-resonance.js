import {vlength,vsub,vnorm,vscale,vdot} from './planet-volume.js';
// Fictional guardian's two-step resonance. Distances are game units.
// Both authority and presentation use the same local radial band, never a
// global room effect or a painted ring that damages across solid terrain.
export function wardenResonanceBand(profile,type){
 if(type==='resonance-inner')return {min:0,max:profile.resonanceInner??58,rise:36,damage:profile.resonanceInnerDamage??18};
 if(type==='resonance-outer')return {min:profile.resonanceInner??58,max:profile.pulseRadius??112,rise:36,damage:profile.resonanceOuterDamage??20};
 return null;
}
export function wardenResonanceContains(origin,target,band){
 if(!band)return false;
 const up=vnorm(origin),delta=vsub(target,origin),rise=vdot(delta,up),distance=vlength(vsub(delta,vscale(up,rise)));
 return Math.abs(rise)<=band.rise&&distance>=band.min&&distance<=band.max;
}
