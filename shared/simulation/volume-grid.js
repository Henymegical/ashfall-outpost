import {PLANET_FACES,chartRadial,canonicalChart,planetDistance} from './planet-sphere.js';
import {VOLUME_RADIUS,planetSurfaceRadius,vscale,vnorm,vlength,vsub,vdot,createVolumeSharedDensitySampler} from './planet-volume.js';
import {raycastVolumeContact} from './planet-volume-mesh.js';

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
// Every ground query only uses the hit position, not a mineral or a normal.
// Share exact density nodes for neighbouring terrain/placement anchors while
// retaining the original 4m steps and fourteen crossing bisections.
const groundSamplers=new WeakMap();
export function physicalVolumeGridGround(world,x,y,{accurate=false,faceHint=null}={}){
 const n=volumeGridToRadial(x,y,faceHint);if(!n)return null;
 const r=planetSurfaceRadius(world,n);
 if(accurate){let sample=groundSamplers.get(world);if(!sample){sample=createVolumeSharedDensitySampler(world,16384);groundSamplers.set(world,sample);}const hit=raycastVolumeContact(world,vscale(n,r+80),vscale(n,-1),360,sample);if(hit)return hit.point;}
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
 // A stationary drill is carried by its four outer supports, not by the
 // excavated centre of the shaft. The basic cutting radius cannot reach
 // these support samples. Existing saves therefore recover the same base
 // elevation even after their first few drilling cycles.
 if(accurate&&p.kind==='drill'&&p.volumeGrid){
  const support=[[p.x,p.y],[p.x+p.w,p.y],[p.x+p.w,p.y+p.h],[p.x,p.y+p.h]].map(([x,y])=>physicalVolumeGridGround(world,x,y,{accurate:true,faceHint:face})).filter(Boolean).map(vlength).sort((a,b)=>a-b);
  const radial=volumeGridToRadial(p.x+p.w/2,p.y+p.h/2,face);if(support.length===4&&radial)return vscale(radial,(support[1]+support[2])/2);
 }
 return physicalVolumeGridGround(world,p.x+p.w/2,p.y+p.h/2,{accurate,faceHint:face});
}
function footprintRadii(world,p){
 if(!validVolumeFootprint(p))return null;
 const face=gridFaceAt(p.x,p.y).face,points=[[p.x,p.y],[p.x+p.w,p.y],[p.x+p.w,p.y+p.h],[p.x,p.y+p.h],[p.x+p.w/2,p.y+p.h/2]].map(([x,y])=>physicalVolumeGridGround(world,x,y,{accurate:true,faceHint:face}));
 return points.map(vlength);
}
export function volumeFootprintLevel(world,p,tolerance=7){
 const h=footprintRadii(world,p);return !!h&&Math.max(...h)-Math.min(...h)<=tolerance;
}
// Short belt supports can follow one moderately sloped planar cell, but
// never bridge a sharp hole/ledge. A cargo crate can sit on a stable incline
// too, using the same fitted physical plane; heavy production machines
// still need the old level foundation. This applies only to actual 2x1 crates.
function crateIncline(h,width,height){
 if(!h||h.length!==5||!h.every(Number.isFinite)||!((width===64&&height===32)||(width===32&&height===64)))return false;
 const [a,b,c,d,mid]=h,span=Math.max(...h)-Math.min(...h),dx=((b-a)+(c-d))/(2*width),dy=((d-a)+(c-b))/(2*height);
 return span<=18&&Math.abs(mid-(a+b+c+d)/4)<=3&&Math.abs(a+c-b-d)<=7&&Math.hypot(dx,dy)<=.35;
}
export function volumePlacementRadii(kind,h,width=64,height=32){
 if(!h||h.length!==5||!h.every(Number.isFinite))return false;
 const span=Math.max(...h)-Math.min(...h);if(kind==='crate')return span<=7||crateIncline(h,width,height);if(kind!=='belt')return span<=7;
 const [a,b,c,d,mid]=h;
 return span<=22&&Math.abs(mid-(a+b+c+d)/4)<=4.5&&Math.abs(a+c-b-d)<=8;
}
export function volumePlacementLevel(world,p){return volumePlacementRadii(p.kind,footprintRadii(world,p),p.w,p.h);}
// Do not rotate existing level crates or tilt a box into an unsupported pit.
export function volumeCrateFollowsTerrain(world,p){if(p.kind!=='crate')return false;const h=footprintRadii(world,p);return !!h&&Math.max(...h)-Math.min(...h)>7&&crateIncline(h,p.w,p.h);}
export function volumeFootprintsOverlap(a,b){
 const aa=new Set(volumeFootprintCells(a).map(volumeCellId));
 return volumeFootprintCells(b).some(p=>aa.has(volumeCellId(p)));
}
// Index exact canonical cells, including chart seams; never use a flat
// atlas AABB. Keep live object references so current hp/state is checked by
// the query's predicate. Rebuild only when the footprint layout changes.
export function createVolumeFootprintIndex(props){
 const cells=new Map();
 for(const p of props)for(const id of new Set(volumeFootprintCells(p).map(volumeCellId))){
  let list=cells.get(id);if(!list)cells.set(id,list=[]);list.push(p);
 }
 const at=(cell,predicate=()=>true)=>(cells.get(volumeCellId(cell))??[]).find(predicate)??null;
 return {at,some:(footprint,predicate=()=>true)=>volumeFootprintCells(footprint).some(c=>at(c,predicate)!==null),size:cells.size};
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

// Physical distance from a point to a global footprint, with the point
// projected into that object's own chart even beyond its nominal face edge.
export function volumeDistanceToFootprint(position,p,radius=VOLUME_RADIUS){
 const face=gridFaceAt(p.x,p.y);if(!face)return Infinity;
 const n=vnorm(position),f=PLANET_FACES.find(a=>a.id===face.face),den=vdot(n,f.normal);if(den<=0)return Infinity;
 const x=face.ox+(vdot(n,f.u)/den+1)*VOLUME_GRID_SIZE/2,y=face.oy+(vdot(n,f.v)/den+1)*VOLUME_GRID_SIZE/2;
 const cx=Math.max(p.x,Math.min(x,p.x+p.w)),cy=Math.max(p.y,Math.min(y,p.y+p.h)),closest=volumeGridToRadial(cx,cy,face.face);
 return planetDistance(n,closest,radius);
}
export function volumeGlobalPropCollision(world,position,props,radius=9){
 const r=planetSurfaceRadius(world,position);
 if(vlength(position)<r-28)return false;
 return props.some(p=>p.volumeGrid&&p.kind!=='deposit'&&p.kind!=='belt'&&p.hp!==0&&volumeDistanceToFootprint(position,p,world.radius)<radius);
}
const COLLISION_BUCKET=128;
export function createVolumeCollisionIndex(world,props){
 const buckets=new Map(),key=(x,y,z)=>x+':'+y+':'+z;
 for(const p of props){
  if(!p.volumeGrid||p.kind==='deposit'||p.kind==='belt'||p.hp===0)continue;
  const center=volumeUnitCenter(world,p);if(!center)continue;
  const margin=Math.hypot(p.w,p.h)/2+18,lo=center.map(v=>Math.floor((v-margin)/COLLISION_BUCKET)),hi=center.map(v=>Math.floor((v+margin)/COLLISION_BUCKET));
  for(let z=lo[2];z<=hi[2];z++)for(let y=lo[1];y<=hi[1];y++)for(let x=lo[0];x<=hi[0];x++){const id=key(x,y,z);if(!buckets.has(id))buckets.set(id,[]);buckets.get(id).push(p);}
 }
 const nearby=position=>buckets.get(key(...position.map(v=>Math.floor(v/COLLISION_BUCKET))))??[];
 const collide=position=>{const radius=planetSurfaceRadius(world,position);if(vlength(position)<radius-28)return false;
  return nearby(position).some(p=>p.hp!==0&&volumeDistanceToFootprint(position,p,world.radius)<9);
 };
 // Queried only after a blocked sweep, at the last legal contact point.
 // Project to this footprint's own spherical chart, even across a seam.
 collide.contact=(position,reach=9.4)=>{
  if(vlength(position)<planetSurfaceRadius(world,position)-28)return null;
  let nearest=null,distance=reach;
  for(const p of nearby(position)){if(p.hp===0)continue;const d=volumeDistanceToFootprint(position,p,world.radius);if(d<=distance){nearest=p;distance=d;}}
  if(!nearest)return null;
  const p=nearest,face=gridFaceAt(p.x,p.y),n=vnorm(position),f=PLANET_FACES.find(a=>a.id===face.face),den=vdot(n,f.normal);if(den<=0)return null;
  const x=face.ox+(vdot(n,f.u)/den+1)*VOLUME_GRID_SIZE/2,y=face.oy+(vdot(n,f.v)/den+1)*VOLUME_GRID_SIZE/2,cx=Math.max(p.x,Math.min(x,p.x+p.w)),cy=Math.max(p.y,Math.min(y,p.y+p.h)),closest=volumeGridToRadial(cx,cy,face.face);
  const normal=vnorm(vsub(vscale(n,vdot(n,closest)),closest));return vlength(normal)>.5?{normal,distance,prop:p}:null;
 };
 return collide;
}
