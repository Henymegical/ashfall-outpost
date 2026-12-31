import {PLANET_FACES} from '../shared/simulation/planet-sphere.js';
import {vadd,vsub,vscale,vnorm,vdot,vlength} from '../shared/simulation/planet-volume.js';
import {gridFaceAt,physicalVolumeGridGround} from '../shared/simulation/volume-grid.js';
import {projectPlanetPoint,planetScreenRay} from '../shared/simulation/planet-camera.js';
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

// Actual local chart axes and radial (or short terrain-following belt) normal.
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export function volumeChartAxes(world,p,point,{terrain=false,accurate=false}={}){
 const face=gridFaceAt(p.x,p.y)?.face;if(!face)return null;
 const x=p.x+p.w/2,y=p.y+p.h/2,at=(a,b)=>physicalVolumeGridGround(world,a,b,{accurate,faceHint:face});
 // The same corners used by placement define the plane of a short belt.
 // Fit the two chart derivatives to opposite edges, preserving chart
 // handedness, anisotropy at seams and the real height of both ends.
 let chartX,chartY;const radial=vnorm(point);
 if(terrain){const [a,b,c,d]=[[p.x,p.y],[p.x+p.w,p.y],[p.x+p.w,p.y+p.h],[p.x,p.y+p.h]].map(([u,v])=>at(u,v));chartX=vscale(vadd(vsub(b,a),vsub(c,d)),.5/p.w);chartY=vscale(vadd(vsub(d,a),vsub(c,b)),.5/p.h);}
 else {chartX=vscale(vsub(at(x+8,y),at(x-8,y)),1/16);chartY=vscale(vsub(at(x,y+8),at(x,y-8)),1/16);chartX=vsub(chartX,vscale(radial,vdot(chartX,radial)));chartY=vsub(chartY,vscale(radial,vdot(chartY,radial)));}
 let up=terrain?vnorm(cross(chartX,chartY)):radial;if(vdot(up,radial)<0)up=vscale(up,-1);
 return {east:vnorm(chartX),south:vnorm(chartY),up,chartX,chartY};
}
export function volumeChartPose(camera,point,axes,baseYaw){
 const q=projectPlanetPoint(camera,point);if(!q||!axes)return {yaw:baseYaw,pitch:45,roll:0,offset:0};
 const ray=planetScreenRay(camera,q.x,q.y),normal=axes.up;
 const p=projectPlanetPoint(camera,vadd(point,vscale(normal,24))),e=projectPlanetPoint(camera,vadd(point,vscale(axes.east,24)));
 const pitch=Math.max(8,Math.min(82,Math.asin(Math.max(.10,Math.min(.99,-vdot(normal,ray.direction))))*180/Math.PI));
 const sharedPitch=pitch;
 const roll=p?Math.atan2(p.x-q.x,q.y-p.y):0,c=Math.cos(roll),s=Math.sin(roll);
 const tilt=Math.sin(sharedPitch*Math.PI/180),dx=e?e.x-q.x:1,dy=e?e.y-q.y:0;
 const actual=Math.atan2((-s*dx+c*dy)/tilt,c*dx+s*dy)*180/Math.PI,offset=((actual-baseYaw+540)%360)-180;
 return {yaw:baseYaw+offset,pitch:sharedPitch,roll,offset,actualPitch:pitch};
}

// A stable spatial sharing key. The angle itself is continuous, not a bucket
// which would replace the texture when walking or zooming.
export function volumeArtGroup(p){
 const size=p.kind==='belt'?128:256,face=gridFaceAt(p.x,p.y)?.face??'pz',x=Math.floor(p.x/size)*size,y=Math.floor(p.y/size)*size;
 return {face,x,y,size,variant:[face,x,y,p.kind==='belt'?'terrain':'radial'].join(':')};
}
