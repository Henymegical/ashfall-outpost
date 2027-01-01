import {volumeFogColor} from './volume-distance-fog.js';
import {PIXEL_SIZE} from './pixel-brush.js';
import {directions,outputCell,outputLanes,outputs} from '../shared/simulation/factory.js';
import {CELL} from '../shared/simulation/world.js';
import {gridFaceAt,physicalVolumeGridGround} from '../shared/simulation/volume-grid.js';
import {vadd,vnorm,vscale} from '../shared/simulation/planet-volume.js';
import {projectPlanetPoint} from '../shared/simulation/planet-camera.js';

// A production outlet is a physical address, not a local icon drawn in the
// model's approximated yaw/pitch. Work in the source chart, including the
// face seam, then project the actual receiving cell and chevron in the world.
export function volumeOutputGeometry(world,p){
 if(!p.volumeGrid||p.kind==='belt'||!outputs.includes(p.kind))return null;
 const face=gridFaceAt(p.x,p.y)?.face;if(!face)return null;
 const dir=p.dir??2,[dx,dy]=directions[dir],lane=Math.max(0,Math.min(outputLanes(p)-1,p.portLane??0)),offset=lane*CELL+CELL*.5;
 const x=p.x+(dx>0?p.w:dx<0?0:offset),y=p.y+(dy>0?p.h:dy<0?0:offset),cell=outputCell(p);
 const at=(u,v)=>{const ground=physicalVolumeGridGround(world,x+dx*u-dy*v,y+dy*u+dx*v,{accurate:true,faceHint:face});return vadd(ground,vscale(vnorm(ground),1.7));};
 const dest=physicalVolumeGridGround(world,cell.x+CELL*.5,cell.y+CELL*.5,{accurate:true});
 // Same filled chevron proportions as the conveyor's inked mesh: two
 // broad tapered wings, an actual outer tip and a recessed inner apex.
 const chevron=[[3,-6.5],[7,-6.5],[13,0],[7,6.5],[3,6.5],[9,0]].map(([u,v])=>at(u,v));
 return {cell,dir,lane,port:at(0,0),tip:at(13,0),points:[at(4,-5),at(13,0),at(4,5)],chevron,destination:dest};
}
export function projectVolumeOutput(camera,geometry){if(!geometry)return null;const points=geometry.points.map(p=>projectPlanetPoint(camera,p)),chevron=geometry.chevron.map(p=>projectPlanetPoint(camera,p));return points.every(Boolean)&&chevron.every(Boolean)?{points,chevron,tip:points[1],destination:projectPlanetPoint(camera,geometry.destination)}:null;}

// Cache the *pixel shape*, not the world position. Moving the camera or the
// machine still recomputes its physical receiving cell and depth every frame.
// Quantizing below 1/16th of an art pixel only avoids tiny projection noise.
export function volumeOutputRaster(projection,powered,fog=0){
 const {tip,chevron}=projection,step=Math.max(.85,PIXEL_SIZE*tip.scale),quant=v=>Math.round(v*16)/16;
 const local=chevron.map(q=>({x:quant((q.x-tip.x)/step),y:quant((q.y-tip.y)/step)})),dx=quant(.8*tip.scale/step),dy=quant(1.4*tip.scale/step);
 const ink=0x241e29,face=powered?0xf1c38a:0xa99a9c;
 const key=[volumeFogColor(ink,fog),volumeFogColor(face,fog),dx,dy,...local.flatMap(p=>[p.x,p.y])].join(':');
 return {key,step,local,shadow:local.map(q=>({x:q.x+dx,y:q.y+dy})),ink,face};
}
