import {vnorm} from './planet-volume.js';
// Visual world anchors remain stable through camera rotation. Retain their
// exact radial and most recent physical distance, without retaining deleted
// props or accepting stale coordinates when an array is mutated in place.
const entries=new WeakMap();
function record(p){
 let e=entries.get(p);if(!e||e.x!==p[0]||e.y!==p[1]||e.z!==p[2]){e={x:p[0],y:p[1],z:p[2],radial:null,distX:undefined,distY:undefined,distZ:undefined,distance:0};entries.set(p,e);}return e;
}
export function volumeCachedRadial(p){const e=record(p);return e.radial??=Object.freeze(vnorm([e.x,e.y,e.z]));}
export function volumeDistanceMemo(p,q){
 const e=record(p);if(e.distX===q[0]&&e.distY===q[1]&&e.distZ===q[2])return e.distance;
 e.distX=q[0];e.distY=q[1];e.distZ=q[2];e.distance=Math.hypot(p[0]-q[0],p[1]-q[1],p[2]-q[2]);return e.distance;
}
export function volumePropHorizon(p,eye){const n=volumeCachedRadial(p);return n[0]*(eye[0]-p[0])+n[1]*(eye[1]-p[1])+n[2]*(eye[2]-p[2]);}
