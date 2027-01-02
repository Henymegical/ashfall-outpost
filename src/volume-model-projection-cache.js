import {vdot} from '../shared/simulation/planet-volume.js';
import {projectVolumeModelVertex} from './volume-building-projection.js';
// Only immutable model geometry enters the topology cache. Mechanism
// vertices can be rebuilt in place and use the exact uncached path.
const cache=new WeakMap();
const signed=v=>Object.is(v,-0)?'-0':String(v);
function topology(vertices){
 let old=cache.get(vertices);if(old)return old;
 const points=[],indices=new Uint32Array(vertices.length/7),keys=new Map();
 const low=[Infinity,Infinity,Infinity],high=[-Infinity,-Infinity,-Infinity];
 for(let i=0,k=0;i<vertices.length;i+=7,k++){
  const p=[vertices[i],vertices[i+1],vertices[i+2]],key=p.map(signed).join(':');let id=keys.get(key);
  if(id===undefined){id=points.length;keys.set(key,id);points.push(p);for(let n=0;n<3;n++){low[n]=Math.min(low[n],p[n]);high[n]=Math.max(high[n],p[n]);}}
  indices[k]=id;
 }
 old={points,indices,low,high};cache.set(vertices,old);return old;
}
const item=p=>({p,l:Math.min(p[0][0],p[1][0],p[2][0]),r:Math.max(p[0][0],p[1][0],p[2][0]),t:Math.min(p[0][1],p[1][1],p[2][1]),b:Math.max(p[0][1],p[1][1],p[2][1])});
export function projectedVolumeModelTriangles(vertices,physical,zOffset=.30,immutable=true){
 if(!physical||!vertices?.length)return [];
 const out=[];
 if(!immutable){
  for(let i=0;i<vertices.length;i+=21){const p=[];for(let j=i;j<i+21;j+=7)p.push(projectVolumeModelVertex(physical,[vertices[j],vertices[j+1],vertices[j+2]+zOffset]));out.push(item(p));}
  return out;
 }
 const t=topology(vertices),p=t.points.map(v=>projectVolumeModelVertex(physical,[v[0],v[1],v[2]+zOffset]));
 for(let i=0;i<t.indices.length;i+=3)out.push(item([p[t.indices[i]],p[t.indices[i+1]],p[t.indices[i+2]]]));
 return out;
}
// With a strictly positive perspective denominator, a linear-fractional
// projection reaches its extrema at corners of the source AABB. If the box
// could cross the eye plane, decline the fast rejection and use exact triangles.
export function projectedVolumeModelBounds(vertices,dynamic,physical,zOffset=.30){
 if(!physical||!vertices?.length)return null;
 const t=topology(vertices),low=[...t.low],high=[...t.high];
 for(let i=0;i<(dynamic?.length??0);i+=7)for(let k=0;k<3;k++){low[k]=Math.min(low[k],dynamic[i+k]);high[k]=Math.max(high[k],dynamic[i+k]);}
 let l=Infinity,r=-Infinity,b=-Infinity,top=Infinity;
 for(const x of [low[0],high[0]])for(const y of [low[1],high[1]])for(const z of [low[2]+zOffset,high[2]+zOffset]){
  const p=[x,y,z],den=1+vdot(physical.w,p);if(!Number.isFinite(den)||den<.002)return null;
  const [u,v]=projectVolumeModelVertex(physical,p);if(!Number.isFinite(u)||!Number.isFinite(v))return null;
  l=Math.min(l,u);r=Math.max(r,u);top=Math.min(top,v);b=Math.max(b,v);
 }
 const epsilon=1e-7*Math.max(1,Math.abs(l),Math.abs(r),Math.abs(top),Math.abs(b));
 return {l:l-epsilon,r:r+epsilon,t:top-epsilon,b:b+epsilon};
}
export function volumeModelBoundsMayOverlap(bounds,left,right,top,bottom){
 return !bounds||bounds.r>=left&&bounds.l<=right&&bounds.b>=top&&bounds.t<=bottom;
}
