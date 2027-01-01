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
export function createVolumeStarCasters(){
 const models=new Map();let frame=null,at=-Infinity,signature='',revision=0,positions=new Float32Array(0);
 return (time,position,units,nature,anchor,axes,worldRevision)=>{
  if(frame&&time-at<650&&vlength(vsub(frame,position))<80)return {positions,revision};at=time;frame=[...position];
  const buildings=units.filter(p=>p.hp!==0&&p.kind!=='belt'&&p.kind!=='deposit').map(p=>({p,point:p.volumeApprox??anchor(p)})).filter(({point})=>vlength(vsub(point,position))<1050).sort((a,b)=>vlength(vsub(a.point,position))-vlength(vsub(b.point,position))).slice(0,160);
  const flora=[...nature].filter(p=>p.hp!==0&&['tree','crystal','rock'].includes(p.kind)&&(p.volumeApprox??p.volumeLastPoint)).map(p=>({p,point:p.volumeApprox??p.volumeLastPoint})).filter(({point})=>vlength(vsub(point,position))<720).sort((a,b)=>vlength(vsub(a.point,position))-vlength(vsub(b.point,position))).slice(0,140);
  const stable=(a,b)=>a.p.x-b.p.x||a.p.y-b.p.y||a.p.kind.localeCompare(b.p.kind);buildings.sort(stable);flora.sort(stable);
  const next=worldRevision+'|'+buildings.concat(flora).map(({p})=>[p.kind,p.x,p.y,p.dir,p.w,p.h,p.volumeGroundRevision].join(':')).join('|');if(next===signature)return {positions,revision};signature=next;const vertices=[];
  for(const {p} of buildings){const point=anchor(p),basis=axes(p,point);if(!basis)continue;const key=[p.kind,p.w,p.h,p.dir].join(':');if(!models.has(key)){if(models.size>100)models.clear();models.set(key,buildingMeshModel(p.kind,p.w,p.h,{bodyDir:p.dir}));}const model=models.get(key);if(!model)continue;const v=model.vertices;for(let i=0;i<v.length;i+=7)vertices.push(...volumeModelPoint(point,basis,v.subarray(i,i+3)));}
  for(const {p} of flora)volumeNaturalShadowHull(p.volumeRetireAnchor??anchor(p),p,vertices);
  positions=new Float32Array(vertices);revision++;return {positions,revision};
 };
}
