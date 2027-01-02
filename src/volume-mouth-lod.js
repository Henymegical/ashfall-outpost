import {PLANET_FACES,chartRadial,canonicalChart} from '../shared/simulation/planet-sphere.js';
import {planetSurfaceRadius,vnorm,vscale,vsub,vlength,vadd} from '../shared/simulation/planet-volume.js';
import {raycastVolume} from '../shared/simulation/planet-volume-mesh.js';
const smooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
const mix3=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
export const MOUTH_RELIEF_RADIUS=225;
const mouthCenters=new WeakMap();
function nearMouth(world,p){let cached=mouthCenters.get(world);if(!cached||cached.entrances!==world.entrances||cached.rift!==world.riftFacility){cached={entrances:world.entrances,rift:world.riftFacility,points:[...world.entrances,...(world.riftFacility?.entrances??[])].flatMap(m=>[m.surface,m.tunnel[1]])};mouthCenters.set(world,cached);}
 let d=Infinity;for(const q of cached.points){const x=p[0]-q[0],y=p[1]-q[1],z=p[2]-q[2];d=Math.min(d,x*x+y*y+z*z);}return Math.sqrt(d);}
// Coarse triangles represent the same continuous terrain height field.
 // Their shading normal must describe the local gradient, not a featureless
 // sphere: otherwise a large triangle becomes a false shadow as soon as
 // the fine mesh is replaced.
export function farTerrainNormal(world,radial){
 const n=vnorm(radial),axis=Math.abs(n[2])<.9?[0,0,1]:[1,0,0],dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
 const x=vnorm(vsub(axis,vscale(n,dot(axis,n)))),y=cross(n,x),d=28/world.radius;
 const at=(a,sign)=>{const u=vnorm(vadd(n,vscale(a,d*sign)));return vscale(u,planetSurfaceRadius(world,u));};
 const normal=vnorm(cross(vsub(at(x,1),at(x,-1)),vsub(at(y,1),at(y,-1))));
 return dot(normal,n)>0?normal:vscale(normal,-1);
}
export function physicalMouthRelief(world,radial){
 const n=vnorm(radial),radius=planetSurfaceRadius(world,n),base=vscale(n,radius-8),d=nearMouth(world,vscale(n,radius)),baseNormal=farTerrainNormal(world,n);
 if(d>=MOUTH_RELIEF_RADIUS)return {p:base,n:baseNormal,inset:0};
 // This is a true density ray to the uppermost physical surface. Inside the
 // mouth it meets the exposed descending floor instead of an imaginary
 // smooth planet shell that closes the aperture at lower LODs.
 const hit=raycastVolume(world,vscale(n,radius+64),vscale(n,-1),260);
 if(!hit)return {p:base,n:baseNormal,inset:0};
 const t=1-smooth((d-145)/(MOUTH_RELIEF_RADIUS-145)),actual=vscale(vnorm(hit.point),vlength(hit.point)-3),inset=Math.max(0,Math.min(1,(radius-vlength(hit.point)-5)/52))*t;
 return {p:mix3(base,actual,t),n:vnorm(mix3(baseNormal,hit.normal,t)),inset};
}
// The denser cell collapses intermediate boundary vertices onto the
// lower-resolution edge vertices. Both sides then submit the very same
// endpoints, without a precision-sensitive T-junction. Degenerate edge
// triangles are harmless; the interior strip still covers the full edge.
export function volumeMouthLodEdge(i,level,shared,at){return at(Math.floor(i*shared/level));}
export function mouthAwareFarMesh(world,steps=56,sub=4,coreRadius=100){
 const positions=[],normals=[],colors=[],levels=new Map(),fineCache=new Map(),coarseCache=new Map();let refinedCells=0,actualSamples=0,coreCells=0;
 const key=(f,x,y)=>`${f}:${x}:${y}`;
 for(const face of PLANET_FACES)for(let y=0;y<steps;y++)for(let x=0;x<steps;x++){
  const n=chartRadial(face.id,x+.5,y+.5,steps),p=vscale(n,world.radius),d=nearMouth(world,p);
  // Spend extra triangles only on the physical throat; use half the old
  // subdivisions on the broad outer transition ring to keep the globe
  // within the existing triangle budget.
  if(d<MOUTH_RELIEF_RADIUS+82)levels.set(key(face.id,x,y),d<coreRadius?sub*2: d>=200&&sub%2===0?sub/2:sub);
 }
 const level=(face,x,y)=>{const a=canonicalChart(chartRadial(face,x+.5,y+.5,steps),steps);return levels.get(key(a.face,Math.min(steps-1,Math.floor(a.x)),Math.min(steps-1,Math.floor(a.y))))??1;};
 const coarse=(f,x,y)=>{const k=key(f,x,y);if(coarseCache.has(k))return coarseCache.get(k);const n=chartRadial(f,x,y,steps),v={p:vscale(n,planetSurfaceRadius(world,n)-8),n:farTerrainNormal(world,n),inset:0};coarseCache.set(k,v);return v;};
 function fine(f,x,y){const k=key(f,Math.round(x*sub*2),Math.round(y*sub*2));if(fineCache.has(k))return fineCache.get(k);const n=chartRadial(f,x,y,steps),v=physicalMouthRelief(world,n);if(v.inset>0)actualSamples++;fineCache.set(k,v);return v;}
 const emit=q=>{for(let i=0;i<q.length;i+=3){const a=q[i],b=q[i+1],c=q[i+2];if(a===b||b===c||a===c)continue;for(const t of [a,b,c]){positions.push(...t.p);normals.push(...t.n);colors.push(88,78,Math.round(101+140*t.inset));}}};
 // Every chart corner touches four cells. A coarse neighbour owns that
 // vertex if present; otherwise the actual radial sample is shared.
 const corner=(f,x,y)=>[level(f,x-1,y-1),level(f,x,y-1),level(f,x-1,y),level(f,x,y)].some(v=>v===1)?coarse(f,x,y):fine(f,x,y);
 const edgePoint=(f,x,y,dx,dy,i,L,R)=>volumeMouthLodEdge(i,L,R,k=>k===0?corner(f,x,y):k===R?corner(f,x+dx,y+dy):fine(f,x+dx*k/R,y+dy*k/R));
 for(const f of PLANET_FACES)for(let y=0;y<steps;y++)for(let x=0;x<steps;x++){
  const face=f.id,L=level(face,x,y);
  if(L===1){const a=coarse(face,x,y),b=coarse(face,x+1,y),c=coarse(face,x+1,y+1),d=coarse(face,x,y+1);emit([a,b,c,a,c,d]);continue;}
  refinedCells++;if(L>sub)coreCells++;
  const edge=[level(face,x-1,y),level(face,x+1,y),level(face,x,y-1),level(face,x,y+1)].map(n=>Math.min(n,L));
  const point=(i,j)=>{if(i===0)return edgePoint(face,x,y,0,1,j,L,edge[0]);if(i===L)return edgePoint(face,x+1,y,0,1,j,L,edge[1]);if(j===0)return edgePoint(face,x,y,1,0,i,L,edge[2]);if(j===L)return edgePoint(face,x,y+1,1,0,i,L,edge[3]);return fine(face,x+i/L,y+j/L);};
  for(let j=0;j<L;j++)for(let i=0;i<L;i++){const a=point(i,j),b=point(i+1,j),c=point(i+1,j+1),d=point(i,j+1);emit([a,b,c,a,c,d]);}
 }
 return {positions:Float32Array.from(positions),normals:Float32Array.from(normals),colors:Uint8Array.from(colors),triangles:positions.length/9,refinedCells,actualSamples,coreCells};
}
