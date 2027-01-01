import {vadd,vscale,vdot,vnorm,vsub,vlength} from './planet-volume.js';
import {planetTangentBasis} from './planet-camera.js';
import {raycastVolume} from './planet-volume-mesh.js';
// Fictional luminous fungal crystal: three slow articulated lobes, with
// open gaps between them. The locked windup is the same in solo and coop.
export const PRISM_LOBES=Object.freeze([-.38,0,.38]);
export function prismSporeLobes(position,aim){
 const frame=planetTangentBasis(position,aim),normal=vnorm(aim),rise=vdot(normal,frame.up),flat=vsub(normal,vscale(frame.up,rise)),horizontal=vlength(flat);
 return PRISM_LOBES.map(a=>vnorm(vadd(vadd(vscale(frame.forward,Math.cos(a)*horizontal),vscale(frame.right,Math.sin(a)*horizontal)),vscale(frame.up,rise))));
}
export function prismSporeTell(world,position,aim,range=160){
 const origin=vadd(position,vscale(vnorm(position),18));
 return prismSporeLobes(position,aim).map(direction=>{
  const hit=raycastVolume(world,origin,direction,range),distance=hit?Math.max(0,hit.distance-4):range;
  return {origin,direction,distance,end:vadd(origin,vscale(direction,distance))};
 });
}
