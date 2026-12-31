import {PLANET_FACES,chartRadial,canonicalChart,planetDistance} from './planet-sphere.js';
import {VOLUME_RADIUS,planetSurfaceRadius,vscale,vnorm,vlength,vsub,vdot} from './planet-volume.js';
import {raycastVolume} from './planet-volume-mesh.js';

// Global construction addresses are six regular charts of a single sphere.
// The atlas is address storage only, never physical distance or movement.
// Padding prevents unrelated chart squares from becoming accidental neighbours.
export const VOLUME_GRID_CELL=32,VOLUME_GRID_SIZE=VOLUME_RADIUS*2,VOLUME_GRID_STRIDE=8192;
const OFFSETS=Object.freeze({pz:[0,0],px:[8192,0],py:[16384,0],nx:[0,8192],ny:[8192,8192],nz:[16384,8192]});
const dirs=[[1,0],[0,1],[-1,0],[0,-1]];
export const VOLUME_GRID_SPAWN=Object.freeze({x:VOLUME_GRID_SIZE/2,y:VOLUME_GRID_SIZE/2});
export function gridFaceAt(x,y){
 if(!Number.isFinite(x)||!Number.isFinite(y))return null;
 for(const [face,[ox,oy]] of Object.entries(OFFSETS))if(x>=ox&&x<ox+VOLUME_GRID_SIZE&&y>=oy&&y<oy+VOLUME_GRID_SIZE)return {face,x:x-ox,y:y-oy,ox,oy};
 return null;
}
export function radialToVolumeGrid(radial){
 const a=canonicalChart(radial,VOLUME_GRID_SIZE),[ox,oy]=OFFSETS[a.face],epsilon=1e-7;
 return {face:a.face,x:ox+Math.min(VOLUME_GRID_SIZE-epsilon,a.x),y:oy+Math.min(VOLUME_GRID_SIZE-epsilon,a.y)};
}
export function volumeGridToRadial(x,y,faceHint=null){
 const a=faceHint?{face:faceHint,x:x-OFFSETS[faceHint][0],y:y-OFFSETS[faceHint][1]}:gridFaceAt(x,y);
 return a?chartRadial(a.face,a.x,a.y,VOLUME_GRID_SIZE):null;
}
export function physicalVolumeGridGround(world,x,y,{accurate=false,faceHint=null}={}){
 const n=volumeGridToRadial(x,y,faceHint);if(!n)return null;
 const r=planetSurfaceRadius(world,n);
 if(accurate){const hit=raycastVolume(world,vscale(n,r+80),vscale(n,-1),360);if(hit)return hit.point;}
 return vscale(n,r);
}
export function canonicalVolumeCell(radial){
 const a=radialToVolumeGrid(radial);return {x:Math.floor(a.x/VOLUME_GRID_CELL)*VOLUME_GRID_CELL,y:Math.floor(a.y/VOLUME_GRID_CELL)*VOLUME_GRID_CELL,face:a.face};
}
const same=(a,b)=>a?.x===b?.x&&a?.y===b?.y;
export const volumeCellId=p=>p.x+':'+p.y;
function directNeighbor(cell,dir){
 const origin=gridFaceAt(cell.x,cell.y);if(!origin)return null;
 const [dx,dy]=dirs[dir],radial=chartRadial(origin.face,origin.x+(dx+.5)*VOLUME_GRID_CELL,origin.y+(dy+.5)*VOLUME_GRID_CELL,VOLUME_GRID_SIZE);
 return canonicalVolumeCell(radial);
}
export function volumeGridNeighbor(cell,dir){
 const target=directNeighbor(cell,dir);if(!target)return null;
 // Arrival heading is expressed in the destination chart, not the source
 // chart. Check the real shared neighbour to handle seam rotations.
 const reverse=dirs.findIndex((_,d)=>same(directNeighbor(target,d),cell));
 return {...target,dir:reverse<0?dir:(reverse+2)%4,reverse};
}
export function volumeFootprintCells(p){
 const face=gridFaceAt(p.x,p.y)?.face;if(!face)return [];
 const out=[];
 for(let x=p.x;x<p.x+p.w;x+=VOLUME_GRID_CELL)for(let y=p.y;y<p.y+p.h;y+=VOLUME_GRID_CELL){
  const n=volumeGridToRadial(x+VOLUME_GRID_CELL/2,y+VOLUME_GRID_CELL/2,face);
  if(n)out.push(canonicalVolumeCell(n));
 }
 return out;
}
export function validVolumeFootprint(p){
 if(!gridFaceAt(p.x,p.y)||p.x%VOLUME_GRID_CELL||p.y%VOLUME_GRID_CELL||p.w%VOLUME_GRID_CELL||p.h%VOLUME_GRID_CELL)return false;
 const cells=volumeFootprintCells(p),count=p.w*p.h/VOLUME_GRID_CELL**2;
 return cells.length===count&&new Set(cells.map(volumeCellId)).size===count;
}
export function volumeUnitCenter(world,p,{accurate=false}={}){
 const face=gridFaceAt(p.x,p.y)?.face;if(!face)return null;
 return physicalVolumeGridGround(world,p.x+p.w/2,p.y+p.h/2,{accurate,faceHint:face});
}
export function volumeFootprintLevel(world,p,tolerance=7){
 if(!validVolumeFootprint(p))return false;
 const face=gridFaceAt(p.x,p.y).face,points=[[p.x,p.y],[p.x+p.w,p.y],[p.x+p.w,p.y+p.h],[p.x,p.y+p.h],[p.x+p.w/2,p.y+p.h/2]].map(([x,y])=>physicalVolumeGridGround(world,x,y,{accurate:true,faceHint:face}));
 return Math.max(...points.map(vlength))-Math.min(...points.map(vlength))<=tolerance;
}
export function volumeFootprintsOverlap(a,b){
 const aa=new Set(volumeFootprintCells(a).map(volumeCellId));
 return volumeFootprintCells(b).some(p=>aa.has(volumeCellId(p)));
}
export function volumeGridOutput(p,raw){
 const face=gridFaceAt(p.x,p.y)?.face;if(!face)return null;
 const [dx,dy]=dirs[p.dir],source=canonicalVolumeCell(volumeGridToRadial(raw.x+VOLUME_GRID_CELL/2-dx*VOLUME_GRID_CELL,raw.y+VOLUME_GRID_CELL/2-dy*VOLUME_GRID_CELL,face)),target=canonicalVolumeCell(volumeGridToRadial(raw.x+VOLUME_GRID_CELL/2,raw.y+VOLUME_GRID_CELL/2,face));
 for(let d=0;d<4;d++){const near=volumeGridNeighbor(source,d);if(same(near,target))return near;}
 return {...target,dir:p.dir};
}
export function physicalGridDistance(world,a,b){
 const x=volumeGridToRadial(a.x,a.y),y=volumeGridToRadial(b.x,b.y);return x&&y?planetDistance(x,y,world.radius):Infinity;
}
