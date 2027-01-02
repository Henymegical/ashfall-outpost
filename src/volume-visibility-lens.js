import {vdot} from '../shared/simulation/planet-volume.js';
// A hybrid/parallel camera changes ray origins when its optical blend or
// distance changes, even with an identical eye, heading and image scale.
// A cached positive LOS from another lens can let art or UI cross a wall.
export function captureVolumeVisibilityLens(camera){
 if(!camera)return null;const perspective=camera.perspective??1;
 return {perspective,parallelDistance:(camera.distance??0)*(1-perspective),near:camera.near??0,far:camera.far??Infinity,interior:Boolean(camera.interior),right:camera.right?[...camera.right]:null,up:camera.up?[...camera.up]:null};
}
export function volumeVisibilityLensCompatible(a,b,loose=false){
 if(!a||!b||a.perspective!==b.perspective||a.near!==b.near||a.far!==b.far||a.interior!==b.interior||Math.abs(a.parallelDistance-b.parallelDistance)>=(loose?2:1))return false;
 const axes=(x,y)=>x&&y?vdot(x,y)>(loose?.997:.9994):x===y;
 return axes(a.right,b.right)&&axes(a.up,b.up);
}
