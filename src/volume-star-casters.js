import {buildingMeshModel} from './building-mesh-models.js';
import {volumeModelPoint} from './volume-building-projection.js';
import {planetTangentBasis} from '../shared/simulation/planet-camera.js';
import {vlength,vsub,vadd,vscale} from '../shared/simulation/planet-volume.js';
// Physical casing geometry is the same artifact used by the direct renderer.
// A bounded, low-poly radial hull approximates billboard foliage; it is not
// rotated with the camera. Small rocks and belts use their real contact art.
export function volumeNaturalShadowHull(point,p,out=[]){
 if(!['tree','crystal','rock'].includes(p.kind))return out;
 const frame=planetTangentBasis(point),height=Math.max(9,Math.min(104,(p.artHeight??p.w*.65)*1.25)),radius=Math.max(4,Math.min(30,p.w*.32));
 const at=(a,r,h)=>vadd(point,vadd(vadd(vscale(frame.right,Math.cos(a)*r),vscale(frame.forward,Math.sin(a)*r)),vscale(frame.up,h)));
 const low=p.kind==='tree'?height*.40:height*.12,mid=p.kind==='tree'?height*.69:height*.35,top=vadd(point,vscale(frame.up,height));
 const baseRadius=p.kind==='tree'?Math.max(3,radius*.27):Math.max(3,radius*.45);
 // The old floating canopy started 40% of its height above the ground.
 // A tiny connected trunk/base hull reaches the physical terrain anchor;
 // bury its lower ring slightly to tolerate the coarse mesh support.
 for(let k=0;k<8;k++){const a=k*Math.PI/4,b=(k+1)*Math.PI/4,E=at(a,baseRadius,-4),F=at(b,baseRadius,-4),A=at(a,radius*.37,low),B=at(b,radius*.37,low),C=at(a,radius,mid),D=at(b,radius,mid);out.push(...E,...A,...F,...F,...A,...B,...A,...C,...B,...B,...C,...D,...C,...top,...D);}
 return out;
}
// Keep independent caster meshes so a moving selection, or one edited ground
// anchor, does not transform every unchanged object back into world space.
const same3=(a,b)=>a&&b&&a[0]===b[0]&&a[1]===b[1]&&a[2]===b[2];
const sameAxes=(a,b)=>a&&b&&same3(a.chartX,b.chartX)&&same3(a.chartY,b.chartY)&&same3(a.up,b.up);
function nearestCasters(source,position,radius,max,accept,pointFor){
 const px=position[0],py=position[1],pz=position[2],limit=radius*radius,candidates=[];
 for(const p of source){if(!accept(p))continue;const point=pointFor(p);if(!point)continue;const x=point[0]-px,y=point[1]-py,z=point[2]-pz,dist=x*x+y*y+z*z;if(dist<limit)candidates.push({p,dist});}
 candidates.sort((a,b)=>a.dist-b.dist);return candidates.slice(0,max);
}
export function createVolumeStarCasters(){
 const models=new Map(),geometry=new WeakMap();let frame=null,at=-Infinity,signature='',revision=0,worldAt=null,positions=new Float32Array(0);
 const mesh=(p,point,basis,shape,natural)=>{
  const old=geometry.get(p);if(old&&old.shape===shape&&same3(old.point,point)&&(natural||sameAxes(old.basis,basis)))return old.vertices;
  let vertices;
  if(natural)vertices=new Float32Array(volumeNaturalShadowHull(point,p));
  else{
   if(!basis)return null;
   if(!models.has(shape)){if(models.size>100)models.clear();models.set(shape,buildingMeshModel(p.kind,p.w,p.h,{bodyDir:p.dir}));}const model=models.get(shape);if(!model)return null;
   const v=model.vertices;vertices=new Float32Array(v.length/7*3);for(let i=0,j=0;i<v.length;i+=7,j+=3)vertices.set(volumeModelPoint(point,basis,v.subarray(i,i+3)),j);
  }
  geometry.set(p,{shape,point:[...point],basis:basis?{chartX:[...basis.chartX],chartY:[...basis.chartY],up:[...basis.up]}:null,vertices});return vertices;
 };
 return (time,position,units,nature,anchor,axes,worldRevision)=>{
  if(frame&&worldAt===worldRevision&&time-at<650&&vlength(vsub(frame,position))<80)return {positions,revision};at=time;frame=[...position];worldAt=worldRevision;
  const buildings=nearestCasters(units,position,1050,160,p=>p.hp!==0&&p.kind!=='belt'&&p.kind!=='deposit',p=>p.volumeApprox??anchor(p));
  const flora=nearestCasters(nature,position,800,200,p=>p.hp!==0&&['tree','crystal','rock'].includes(p.kind),p=>p.volumeApprox??p.volumeLastPoint);
  const stable=(a,b)=>a.p.x-b.p.x||a.p.y-b.p.y||a.p.kind.localeCompare(b.p.kind);buildings.sort(stable);flora.sort(stable);
  const next=worldRevision+'|'+buildings.concat(flora).map(({p})=>[p.kind,p.x,p.y,p.dir,p.w,p.h,p.artHeight,p.volumeGroundRevision].join(':')).join('|');if(next===signature)return {positions,revision};signature=next;
  const chunks=[];let total=0;const keep=verts=>{if(verts){chunks.push(verts);total+=verts.length;}};
  for(const {p} of buildings){const point=anchor(p),basis=axes(p,point);keep(mesh(p,point,basis,[p.kind,p.w,p.h,p.dir].join(':'),false));}
  for(const {p} of flora)keep(mesh(p,p.volumeRetireAnchor??anchor(p),null,[p.kind,p.w,p.artHeight].join(':'),true));
  positions=new Float32Array(total);let offset=0;for(const vertices of chunks){positions.set(vertices,offset);offset+=vertices.length;}
  revision++;return {positions,revision};
 };
}
