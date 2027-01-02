import {caveWalkSlice,caveSectionRoof} from './volume-cave-walk-slice.js';
import {connectedSectionAir} from './volume-section-connectivity.js';
import {VOLUME_VOXEL,VOLUME_CHUNK_CELLS,volumeChunk,densityNode,volumeGeology,vdot,vsub,vnorm,vadd,vscale,sampleVolumeDensity} from './planet-volume.js';
import {MATERIALS} from './materials.js';
const C=VOLUME_CHUNK_CELLS,S=C+1;
const cube=[[0,0,0],[1,0,0],[1,1,0],[0,1,0],[0,0,1],[1,0,1],[1,1,1],[0,1,1]];
const tetra=[[0,5,1,6],[0,1,2,6],[0,2,3,6],[0,3,7,6],[0,7,4,6],[0,4,5,6]];
const edges=[[0,1],[0,2],[0,3],[1,2],[1,3],[2,3]];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
// A fast coarse cell has exact 16 m contour samples on every chunk face.
// Neighbouring full meshes use the same face diagonals, avoiding a T-junction
// when a worker swaps one chunk before the other. Transition tetrahedra are
// cached by local grid coordinate; interior coarse cells remain unchanged.
const previewTopologyCache=new Map();
function previewTopology(x,y,z){
 const key=(z*S+y)*S+x;if(previewTopologyCache.has(key))return previewTopologyCache.get(key);
 const start=[x,y,z],p=[],t=[],indices=new Map(),add=q=>{const k=(q[2]*S+q[1])*S+q[0];if(!indices.has(k)){indices.set(k,p.length);p.push(q);}return indices.get(k);};
 const center=add(start.map(v=>v+2));
 for(let axis=0;axis<3;axis++)for(let side=0;side<2;side++){
  const u=(axis+1)%3,v=(axis+2)%3,face=start[axis]+side*4,point=(a,b)=>{const q=[...start];q[axis]=face;q[u]+=a;q[v]+=b;return q;},tri=(a,b,c)=>t.push([center,add(a),add(b),add(c)]);
  if(face===0||face===C){for(let j=0;j<4;j++)for(let i=0;i<4;i++){const a=point(i,j),b=point(i+1,j),c=point(i+1,j+1),d=point(i,j+1);tri(a,b,c);tri(a,c,d);}continue;}
  const corners=[point(0,0),point(4,0),point(4,4),point(0,4)],ring=[];
  for(let i=0;i<4;i++){const a=corners[i],b=corners[(i+1)%4];ring.push(a);if(a.some((n,k)=>n===b[k]&&(n===0||n===C)))for(let j=1;j<4;j++)ring.push(a.map((n,k)=>n+(b[k]-n)*j/4));}
  if(ring.length===4){tri(corners[0],corners[1],corners[2]);tri(corners[0],corners[2],corners[3]);}
  else for(let i=0;i<ring.length;i++)tri(point(2,2),ring[i],ring[(i+1)%ring.length]);
 }
 const value={p,t};previewTopologyCache.set(key,value);return value;
}
export function meshVolumeChunk(world,id,{preview=false}={}){
 const step=preview?4:1,chunk=preview?{origin:id.split(':').map(n=>Number(n)*C),revision:world.revisions.get(id)??0,solid:true,air:true}:volumeChunk(world,id),{origin,values}=chunk,positions=[],normals=[],colors=[],materials=[],gradient=new Map(),sampled=new Map();
 const at=preview?(x,y,z)=>{const k=(z*S+y)*S+x;if(!sampled.has(k))sampled.set(k,densityNode(world,origin[0]+x,origin[1]+y,origin[2]+z));return sampled.get(k);}: (x,y,z)=>values[(z*S+y)*S+x];
 const grad=(x,y,z)=>{const k=x+':'+y+':'+z;if(gradient.has(k))return gradient.get(k);
  const a=origin[0]+x,b=origin[1]+y,c=origin[2]+z,n=vnorm([densityNode(world,a-1,b,c)-densityNode(world,a+1,b,c),densityNode(world,a,b-1,c)-densityNode(world,a,b+1,c),densityNode(world,a,b,c-1)-densityNode(world,a,b,c+1)]);
  gradient.set(k,n);return n;
 };
 const physical=p=>p.map((v,i)=>(origin[i]+v)*VOLUME_VOXEL);
 if(!chunk.solid||!chunk.air)return {id,revision:chunk.revision,positions:new Float32Array(),normals:new Float32Array(),colors:new Uint8Array(),materials,triangles:0};
 for(let z=0;z<C;z+=step)for(let y=0;y<C;y+=step)for(let x=0;x<C;x+=step){
  const boundary=preview&&(x===0||y===0||z===0||x+step===C||y+step===C||z+step===C),topology=boundary?previewTopology(x,y,z):null,p=topology?.p??cube.map(v=>[x+v[0]*step,y+v[1]*step,z+v[2]*step]),d=p.map(v=>at(...v));
  if(d.every(v=>v>=0)||d.every(v=>v<0))continue;
  for(const t of topology?.t??tetra){
   const points=[];
   for(const [a,b] of edges){const i=t[a],j=t[b],di=d[i],dj=d[j];if((di>=0)===(dj>=0))continue;
    const k=di/(di-dj),q=p[i].map((v,n)=>v+(p[j][n]-v)*k),g=grad(...p[i]),h=grad(...p[j]),normal=vnorm(g.map((v,n)=>v+(h[n]-v)*k));
    // Exact global edge interpolation, including shared chunk boundary nodes.
    const real=physical(q);if(!points.some(v=>Math.hypot(...vsub(v.p,real))<1e-6))points.push({p:real,n:normal});
   }
   if(points.length<3)continue;
   const center=vscale(points.reduce((a,b)=>vadd(a,b.p),[0,0,0]),1/points.length),normal=vnorm(points.reduce((a,b)=>vadd(a,b.n),[0,0,0]));
   const u=vnorm(vsub(points[0].p,center)),v=vnorm(cross(normal,u));
   points.sort((a,b)=>Math.atan2(vdot(vsub(a.p,center),v),vdot(vsub(a.p,center),u))-Math.atan2(vdot(vsub(b.p,center),v),vdot(vsub(b.p,center),u)));
   const material=volumeGeology(world,vsub(center,vscale(normal,2))),c=MATERIALS[material]?.color??0x938a99,shade=[c>>16&255,c>>8&255,c&255];
   for(let j=1;j<points.length-1;j++){
    let tri=[points[0],points[j],points[j+1]];
    const n=cross(vsub(tri[1].p,tri[0].p),vsub(tri[2].p,tri[0].p));if(vdot(n,n)<1e-10)continue;if(vdot(n,normal)<0)tri=[tri[0],tri[2],tri[1]];
    for(const q of tri){positions.push(...q.p);normals.push(...q.n);colors.push(...shade);}
    materials.push(material);
   }
  }
 }
 return {id,revision:chunk.revision,positions:Float32Array.from(positions),normals:Float32Array.from(normals),colors:Uint8Array.from(colors),materials,triangles:positions.length/9};
}
// Lighting needs only the physical contact, never a mining normal/material.
// Same 4m steps and fourteen bisections as raycastVolume; caller can reuse
// the exact local-density sampler across a whole set of neighboring rays.
export function raycastVolumeContact(world,origin,direction,maxDistance=2200,sample=p=>sampleVolumeDensity(world,p)){
 const d=vnorm(direction),step=VOLUME_VOXEL/4;let previous=sample(origin);if(previous>0)return null;
 for(let distance=step;distance<=maxDistance;distance+=step){const p=vadd(origin,vscale(d,distance)),density=sample(p);if(density>=0&&previous<0){let a=distance-step,b=distance;for(let i=0;i<14;i++){const m=(a+b)/2;if(sample(vadd(origin,vscale(d,m)))>=0)b=m;else a=m;}return {point:vadd(origin,vscale(d,(a+b)/2)),distance:(a+b)/2};}previous=density;}
 return null;
}
export function raycastVolume(world,origin,direction,maxDistance=2200){
 const d=vnorm(direction),step=VOLUME_VOXEL/4;let previous=sampleVolumeDensity(world,origin);
 // A ray starting inside rock is not allowed to magically select a far face.
 if(previous>0)return null;
 for(let distance=step;distance<=maxDistance;distance+=step){
  const p=vadd(origin,vscale(d,distance)),density=sampleVolumeDensity(world,p);if(density>=0&&previous<0){
   let a=distance-step,b=distance;for(let i=0;i<14;i++){const m=(a+b)/2;if(sampleVolumeDensity(world,vadd(origin,vscale(d,m)))>=0)b=m;else a=m;}
   const at=vadd(origin,vscale(d,(a+b)/2)),e=VOLUME_VOXEL*.18,normal=vnorm([0,1,2].map(i=>{const lo=[...at],hi=[...at];lo[i]-=e;hi[i]+=e;return sampleVolumeDensity(world,lo)-sampleVolumeDensity(world,hi);}));
   return {point:at,normal,distance:(a+b)/2,material:volumeGeology(world,vsub(at,vscale(normal,2)))};
  }
  previous=density;
 }
 return null;
}

// A real cross-section of the solid rock used only by the camera. It is
// generated from the same world density, never inserted into collision or edits.
// The curved section lies at a constant radius, matching the shader's roof cut.
export function meshVolumeSection(world,center,height,{radius=480,step=16,slope=[0,0,0],rear=[0,0,0],connected=true,preferWalk=false}={}){
 let base=Math.hypot(...center)+height;const radial=vnorm(center),axis=Math.abs(radial[2])>.94?[1,0,0]:[0,0,1],right=vnorm(cross(axis,radial)),forward=vnorm(cross(radial,right));
 const centerSlope=vdot(center,slope),centerRear=vdot(center,rear);
 let walk=null;const onSection=(direction,layerBase=base)=>{
  if(walk&&layerBase===base)return vscale(vnorm(direction),caveSectionRoof(walk,direction));
  const d=vnorm(direction),den=1-vdot(d,slope),rearDot=vdot(d,rear),b=layerBase-centerSlope,flat=b/den;
  if(flat*rearDot-centerRear<=0)return vscale(d,flat);
  const adjusted=(b-centerRear*.26)/Math.max(.4,den-rearDot*.26);
  return vscale(d,adjusted*rearDot-centerRear<=100?adjusted:(b+26)/den);
 };
 const n=Math.ceil(radius/step),side=2*n+1,points=new Array(side*side),positions=[],normals=[],colors=[];
 const direction=(x,y)=>vadd(vscale(radial,base),vadd(vscale(right,(x-n)*step),vscale(forward,(y-n)*step)));
 let connectivity=null,hiddenAir=0;
 let chart={base,center:[...center],slope,rear,side,step,n,radial,right,forward};
 // A genuine walkable floor can be prepared while the visible section is
 // still opening. Encode it against a stable local radius, not the high
 // temporary visual roof; if the search fails retain the original cap.
 if(connected&&(height<=40||preferWalk)){
  const walkChart=preferWalk&&height>40?{...chart,base:Math.hypot(...center)+32}:chart;
  const slice=caveWalkSlice(world,center,walkChart);
  if(slice){chart=walkChart;base=chart.base;walk={...chart,...slice};connectivity={top:walk.mask,count:walk.count};}
 }
 if(!walk&&connected&&height<=74){
  const low=Math.hypot(...center)-32,layers=Math.max(2,Math.ceil((base-low)/step)+1),spacing=(base-low)/(layers-1),headLayer=Math.max(0,Math.min(layers-1,Math.round(48/spacing)));
  connectivity=connectedSectionAir(side,layers,[n,n,headLayer],(x,y,z)=>sampleVolumeDensity(world,onSection(direction(x,y),low+spacing*z)));
 }
 for(let y=-n;y<=n;y++)for(let x=-n;x<=n;x++){
  const p=onSection(vadd(vscale(radial,base),vadd(vscale(right,x*step),vscale(forward,y*step))));
  const i=(y+n)*side+x+n,d=sampleVolumeDensity(world,p);
  // Fill visually sealed or disconnected air with the same cap material,
  // leaving the actual underlying geometry and editable rock untouched.
  const hidden=connectivity&&d<0&&!connectivity.top[i];if(hidden)hiddenAir++;const rim=!connectivity||[-side,side,-1,1,0].some(o=>{const j=i+o;return j>=0&&j<connectivity.top.length&&connectivity.top[j]&&Math.abs(j%side-i%side)<=1;});points[i]={p,d:hidden?Math.max(24,-d):d,rim};
 }
 const clip=triangle=>{
  const polygon=[];for(let i=0;i<3;i++){const a=triangle[i],b=triangle[(i+1)%3];if(a.d>=0)polygon.push(a);if((a.d>=0)!==(b.d>=0)){const t=a.d/(a.d-b.d);polygon.push({p:onSection(vadd(a.p,vscale(vsub(b.p,a.p),t))),d:0,rim:true});}}
  for(let i=1;i<polygon.length-1;i++)for(const q of [polygon[0],polygon[i],polygon[i+1]]){positions.push(...q.p);normals.push(...vnorm(q.p));const rim=q.rim?Math.exp(-Math.abs(q.d)/12):0;colors.push(Math.round(255*rim),54,67);}
 };
 for(let y=0;y<side-1;y++)for(let x=0;x<side-1;x++){
  const a=points[y*side+x],b=points[y*side+x+1],c=points[(y+1)*side+x+1],d=points[(y+1)*side+x];
  clip([a,b,c]);clip([a,c,d]);
 }
 return {positions:Float32Array.from(positions),normals:Float32Array.from(normals),colors:Uint8Array.from(colors),triangles:positions.length/9,connectivity:{reachable:connectivity?.count??0,hiddenAir,walkable:walk?.count??0,span:walk?walk.max-walk.min:0},aperture:connectivity?{...chart,mask:connectivity.top.slice(),...(walk?{roof:walk.roof,floor:walk.floor}:{})}:null};
}
