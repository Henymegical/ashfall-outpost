import {PLANET_FACES} from '../shared/simulation/planet-sphere.js';
import {vsub,vscale,vnorm,vdot,vlength} from '../shared/simulation/planet-volume.js';
import {gridFaceAt,physicalVolumeGridGround} from '../shared/simulation/volume-grid.js';
import {projectPlanetPoint} from '../shared/simulation/planet-camera.js';
// Art-space X/Y must agree with the physical chart axes, not the camera's
// transported movement basis. At the starter pole these differ by 180°.
export function volumeChartArtYaw(camera,faceId){
 const face=PLANET_FACES.find(f=>f.id===faceId),up=vnorm(camera.target);if(!face)return camera.yaw*180/Math.PI;
 let x=vsub(face.u,vscale(up,vdot(up,face.u)));if(vlength(x)<1e-5)x=vsub(face.v,vscale(up,vdot(up,face.v)));x=vnorm(x);
 const tilt=Math.max(.15,Math.sin(camera.pitch??Math.PI/4));return Math.atan2(-vdot(x,camera.up)/tilt,vdot(x,camera.right))*180/Math.PI;
}
export function volumeGroundFootprint(world,p){
 const face=gridFaceAt(p.x,p.y)?.face;if(!face)return [];
 return [[p.x,p.y],[p.x+p.w,p.y],[p.x+p.w,p.y+p.h],[p.x,p.y+p.h]].map(([x,y])=>physicalVolumeGridGround(world,x,y,{accurate:true,faceHint:face}));
}
export const projectVolumeFootprint=(camera,points)=>points.map(p=>projectPlanetPoint(camera,p));
// Local chart scale compensates compression near cube-face edges while
// keeping the common model texture reusable within the face.
export function volumeChartScale(world,p){
 const face=gridFaceAt(p.x,p.y)?.face;if(!face)return 1;const x=p.x+p.w/2,y=p.y+p.h/2;
 const a=physicalVolumeGridGround(world,x-8,y,{faceHint:face}),b=physicalVolumeGridGround(world,x+8,y,{faceHint:face}),c=physicalVolumeGridGround(world,x,y-8,{faceHint:face}),d=physicalVolumeGridGround(world,x,y+8,{faceHint:face});return Math.sqrt(vlength(vsub(b,a))*vlength(vsub(d,c)))/16;
}
export const bodyQuarterTurn=dir=>((dir??2)-2)*90;
