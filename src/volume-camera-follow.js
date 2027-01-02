import {vadd,vsub,vscale,vlength,vdot,vnorm,volumeDepth,sampleVolumeDensity} from '../shared/simulation/planet-volume.js';
const cap=(v,n)=>{const l=vlength(v);return l>n?vscale(v,n/l):v;};
const smooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
// Surface-local depressions are still exterior. Only begin the cave camera
// cut when a genuine overhang is ahead or above the player's position.
// Sample the same physical density as collision; no camera-yaw dependence.
export function volumeOverheadRock(world,position){
 const up=vnorm(position),limit=Math.max(54,volumeDepth(world,position)+30);
 let cover=0;
 // A deep excavated open shaft still has sky. Actual solid density above
 // the actor, not a nominal depth threshold, determines the optical mode.
 for(let h=22;h<=limit;h+=12){cover=Math.max(cover,smooth((sampleVolumeDensity(world,vadd(position,vscale(up,h)))-1)/5));if(cover>=.999)return 1;}
 return cover;
}
// A tiny side lip is not a cavern ceiling. Require the central column
// plus a majority of neighbouring head-width columns before changing the
// optical mode. A real roof still yields full cover.
export function volumeBroadOverheadRock(world,position){
 const central=volumeOverheadRock(world,position);if(central<.12)return 0;
 const n=vnorm(position),axis=Math.abs(n[2])<.9?[0,0,1]:[1,0,0],right=vnorm(vsub(axis,vscale(n,vdot(axis,n)))),forward=[n[1]*right[2]-n[2]*right[1],n[2]*right[0]-n[0]*right[2],n[0]*right[1]-n[1]*right[0]];
 const near=[right,forward,vscale(right,-1),vscale(forward,-1)].map(d=>volumeOverheadRock(world,vadd(position,vscale(d,12)))).sort((a,b)=>a-b);
 return Math.min(central,near[1]);
}
// Mode hysteresis avoids entering/exiting the physical cave camera every
// time a short step switches one terrain ray near an excavation edge.
export function advanceVolumeCaveLens(rig,cut,dt,depth){
 const threshold=rig.covered?.08:.22,desired=cut>threshold;
 if(desired===Boolean(rig.covered)){rig.pending=0;return rig.covered?Math.max(.34,Math.min(1,(cut-.08)/.22)):0;}
 rig.pending=(rig.pending??0)+Math.max(0,Math.min(100,dt));
 if(rig.pending>=(desired?(depth<100?400:180):300)){rig.covered=desired;rig.pending=0;}
 return rig.covered?Math.max(.34,Math.min(1,(cut-.08)/.22)):0;
}
export function volumeEntranceCutaway(world,position,depth=volumeDepth(world,position)){
 const cut=Math.max(0,Math.min(1,(depth-12)/65));if(cut===0)return 0;
 const own=volumeBroadOverheadRock(world,position);if(own>=.999)return cut;
 const m=[...world.entrances,...(world.riftFacility?.entrances??[])].find(e=>e.entry&&vlength(vsub(e.surface,position))<225);
 if(!m)return cut*own;
 const {forward}=m.entry,up=vnorm(position),ahead=d=>vadd(position,vadd(vscale(forward,d),vscale(up,-d*.40)));
 // Start gently only when real roof approaches, not when an open pit deepens.
 return cut*Math.max(own,.30*volumeOverheadRock(world,ahead(35)),.12*volumeOverheadRock(world,ahead(68)));
}
// Anticipate the physical mouth before stepping under its roof, only near
// the actual approach corridor. This is lens framing, not excavation.
export function volumeEntranceApproach(world,position,depth=volumeDepth(world,position)){
 if(depth>110)return 0;
 let factor=0;
 for(const m of [...world.entrances,...(world.riftFacility?.entrances??[])]){
  if(!m.entry||vlength(vsub(m.surface,position))>190)continue;
  const offset=vsub(position,m.surface),along=vdot(offset,m.entry.forward),side=m.entry.side?Math.abs(vdot(offset,m.entry.side)):vlength(vsub(offset,vadd(vscale(vnorm(m.surface),vdot(offset,vnorm(m.surface))),vscale(m.entry.forward,along)))),scale=m.entry.lengthScale??1;
  const near=smooth((175-vlength(offset))/145),corridor=1-smooth((side-35*scale)/(85*scale));
  const approach=smooth((along+135*scale)/(135*scale)),away=1-smooth((along-110*scale)/(95*scale));
  factor=Math.max(factor,.58*near*corridor*approach*away);
 }
 return factor;
}
// A purely visual orbit target with bounded lag and velocity lead. World
// input, aiming, collision and game state use the real actor position.
export function createVolumeCameraFollow(){return {focus:null,last:null,lead:[0,0,0]};}
export function updateVolumeCameraFollow(rig,position,up,dt,moving,locked){
 const frame=Math.max(1,Math.min(100,dt||16.667));
 if(!rig.focus||locked||vlength(vsub(position,rig.last))>130){rig.focus=[...position];rig.last=[...position];rig.lead=[0,0,0];return rig.focus;}
 const diff=vsub(position,rig.last);rig.last=[...position];
 const lateral=vsub(diff,vscale(up,vdot(diff,up)));
 const ahead=moving?cap(vscale(lateral,95/frame),25):[0,0,0];
 rig.lead=vadd(rig.lead,vscale(vsub(ahead,rig.lead),1-Math.exp(-frame/(moving?105:82))));
 if(!moving&&vlength(rig.lead)<.12)rig.lead=[0,0,0];
 const target=vadd(position,rig.lead);rig.focus=vadd(rig.focus,vscale(vsub(target,rig.focus),1-Math.exp(-frame/92)));
 rig.focus=vadd(position,cap(vsub(rig.focus,position),48));
 if(!moving&&vlength(vsub(rig.focus,position))<.08)rig.focus=[...position];
 return rig.focus;
}
