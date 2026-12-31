import {vadd,vsub,vscale,vlength,vdot} from '../shared/simulation/planet-volume.js';
const cap=(v,n)=>{const l=vlength(v);return l>n?vscale(v,n/l):v;};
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
