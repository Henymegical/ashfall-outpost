// Previous uniform 4x mouth refinement. Kept only for geometry QA.
import {PLANET_FACES,chartRadial,canonicalChart} from '../shared/simulation/planet-sphere.js';
import {planetSurfaceRadius,vnorm,vscale} from '../shared/simulation/planet-volume.js';
import {physicalMouthRelief,farTerrainNormal,MOUTH_RELIEF_RADIUS} from '../src/volume-mouth-lod.js';
const mix3=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
function nearMouth(world,p){let d=Infinity;for(const m of [...world.entrances,...(world.riftFacility?.entrances??[])])for(const q of [m.surface,m.tunnel[1]]){const x=p[0]-q[0],y=p[1]-q[1],z=p[2]-q[2];d=Math.min(d,x*x+y*y+z*z);}return Math.sqrt(d);}
export function previousMouthAwareFarMesh(world,steps=56,sub=4){
 const positions=[],normals=[],colors=[],faceSet=new Set(),cache=new Map(),coarseCache=new Map();let refinedCells=0,actualSamples=0;
 const key=(f,x,y)=>`${f}:${x}:${y}`;
 for(const face of PLANET_FACES)for(let y=0;y<steps;y++)for(let x=0;x<steps;x++){
  const n=chartRadial(face.id,x+.5,y+.5,steps),p=vscale(n,world.radius);
  if(nearMouth(world,p)<MOUTH_RELIEF_RADIUS+82)faceSet.add(key(face.id,x,y));
 }
 const refined=(face,x,y)=>{const a=canonicalChart(chartRadial(face,x+.5,y+.5,steps),steps);return faceSet.has(key(a.face,Math.min(steps-1,Math.floor(a.x)),Math.min(steps-1,Math.floor(a.y))));};
 const coarse=(f,x,y)=>{const k=key(f,x,y);if(coarseCache.has(k))return coarseCache.get(k);const n=chartRadial(f,x,y,steps),v={p:vscale(n,planetSurfaceRadius(world,n)-8),n:farTerrainNormal(world,n),inset:0};coarseCache.set(k,v);return v;};
 function fine(f,x,y){const k=key(f,Math.round(x*sub),Math.round(y*sub));if(cache.has(k))return cache.get(k);const n=chartRadial(f,x,y,steps),v=physicalMouthRelief(world,n);if(v.inset>0)actualSamples++;cache.set(k,v);return v;}
 const lerp=(a,b,t)=>({p:mix3(a.p,b.p,t),n:vnorm(mix3(a.n,b.n,t)),inset:a.inset+(b.inset-a.inset)*t});
 const emit=q=>{for(const t of q){positions.push(...t.p);normals.push(...t.n);colors.push(88,78,Math.round(101+140*t.inset));}};
 for(const f of PLANET_FACES)for(let y=0;y<steps;y++)for(let x=0;x<steps;x++){
  const face=f.id;
  if(!refined(face,x,y)){const a=coarse(face,x,y),b=coarse(face,x+1,y),c=coarse(face,x+1,y+1),d=coarse(face,x,y+1);emit([a,b,c,a,c,d]);continue;}
  refinedCells++;
  // Refined edges meet adjacent coarse triangles by exact linear
  // interpolation, including across cube chart seams. No open annulus.
  const edge=[refined(face,x-1,y),refined(face,x+1,y),refined(face,x,y-1),refined(face,x,y+1)],a=coarse(face,x,y),b=coarse(face,x+1,y),c=coarse(face,x+1,y+1),d=coarse(face,x,y+1);
  const point=(i,j)=>{if(i===0&&!edge[0])return lerp(a,d,j/sub);if(i===sub&&!edge[1])return lerp(b,c,j/sub);if(j===0&&!edge[2])return lerp(a,b,i/sub);if(j===sub&&!edge[3])return lerp(d,c,i/sub);return fine(face,x+i/sub,y+j/sub);};
  for(let j=0;j<sub;j++)for(let i=0;i<sub;i++){const a=point(i,j),b=point(i+1,j),c=point(i+1,j+1),d=point(i,j+1);emit([a,b,c,a,c,d]);}
 }
 return {positions:Float32Array.from(positions),normals:Float32Array.from(normals),colors:Uint8Array.from(colors),triangles:positions.length/9,refinedCells,actualSamples};
}
