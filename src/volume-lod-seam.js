import {VOLUME_CHUNK,VOLUME_VOXEL} from '../shared/simulation/planet-volume.js';
const clamp=v=>Math.max(0,Math.min(1,Number(v)||0));
// Neighbor readiness is measured from installed geometry, not an arbitrary
// radius around the player. The same edge descriptor is shared by the color
// and Phaser depth passes; no extra GPU mesh, draw call or texture.
// Cache only fixed lattice addresses, never when a neighbour is ready.
// The live fade factors are still recalculated at each draw and their
// arrays are not reused across the color/depth passes of different frames.
const seamTopology=new Map();
export function volumeLodSeam(id,ready){
 let c=seamTopology.get(id);if(!c){const cell=id.split(':').map(Number),min=Object.freeze(cell.map(v=>v*VOLUME_CHUNK)),lo=[],hi=[];for(let i=0;i<3;i++){const a=[...cell],b=[...cell];a[i]--;b[i]++;lo.push(a.join(':'));hi.push(b.join(':'));}c={min,lo,hi};if(seamTopology.size>=1024)seamTopology.clear();seamTopology.set(id,c);}
 const low=[],high=[];for(let i=0;i<3;i++){low.push(1-clamp(ready(c.lo[i])));high.push(1-clamp(ready(c.hi[i])));}return {min:c.min,low,high};
}
export const volumeLodSeamGLSL=()=>`
uniform vec3 uChunkMin,uChunkEdgeLow,uChunkEdgeHigh;
// At the horizon the two relief levels can be many screen pixels apart.
// Keep installed near triangles opaque rather than dithering the top skin
// into the lower shell and exposing underground geometry.
float volumeGrazingExterior(vec3 player,vec3 view,float depth,float cutaway){
 return step(depth,650.)*step(cutaway,.06)*(1.-smoothstep(.20,.45,-dot(normalize(player),view)));
}
// Entering an open excavation must not flip the entire visible terrain
// between near and coarse meshes at a single actor depth. Both color and
// depth passes use exactly the same continuous exterior weight.
float volumeExteriorLodWeight(float depth,float cutaway){
 return (1.-smoothstep(10.,42.,depth))*(1.-smoothstep(.035,.14,cutaway));
}
float volumeLodEdgeBlend(vec3 point){
 vec3 local=clamp(point-uChunkMin,vec3(0.),vec3(${VOLUME_CHUNK}.));
 // Vertical chunk boundaries should not dissolve the top of a flat planet
 // merely because sky or deep bedrock has not been loaded.
 vec3 weight=1.-smoothstep(vec3(.65),vec3(.93),abs(normalize(point)));
 vec3 lo=(1.-smoothstep(vec3(0.),vec3(100.),local))*uChunkEdgeLow*weight;
 vec3 hi=(1.-smoothstep(vec3(0.),vec3(100.),vec3(${VOLUME_CHUNK}.)-local))*uChunkEdgeHigh*weight;
 vec3 edge=max(lo,hi);return max(edge.x,max(edge.y,edge.z));
}
`;

// A local ball may replace the distant shell only when every intersecting
// chunk has finished installing. A missing chunk contracts the safe radius.
export function readyVolumeBackdropCut(position,ready){
 const center=position.map(v=>Math.floor(v/VOLUME_CHUNK));let radius=230;
 for(let dz=-2;dz<=2;dz++)for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){
  const cell=[center[0]+dx,center[1]+dy,center[2]+dz];if(ready(cell.join(':')))continue;
  const d=Math.hypot(...cell.map((n,i)=>Math.max(0,n*VOLUME_CHUNK-position[i],position[i]-(n+1)*VOLUME_CHUNK)));
  radius=Math.min(radius,Math.max(0,d-12));
 }
 return radius;
}
// A loaded physical entrance replaces the coarse globe locally. The globe
// cannot remain as an opaque plug over a deeper, fully prepared mouth.
const boundsCache=new WeakMap();
// Actual edited node footprint, not its entire 256 m chunk. Masking the
// whole cell created see-through straight strips at cell boundaries far
// from the excavation. Pad the edited lattice by two voxels for the
// marching tetrahedra and the slightly inset coarse shell.
export function editedVolumeBounds(world,id,pad=32){
 const nodes=world.editChunks.get(id),revision=world.revisions.get(id)??0;if(!nodes?.size)return null;
 let cache=boundsCache.get(world);if(!cache){cache=new Map();boundsCache.set(world,cache);}
 const prior=cache.get(id);if(prior?.revision===revision&&prior.pad===pad&&prior.nodes===nodes)return prior;
 const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
 for(const key of nodes){const p=key.split(':').map(n=>Number(n)*VOLUME_VOXEL);for(let i=0;i<3;i++){min[i]=Math.min(min[i],p[i]-pad);max[i]=Math.max(max[i],p[i]+pad);}}
 const value={min,max,revision,pad,nodes};cache.set(id,value);return value;
}
export function readyEditedVolumeChunks(world,meshes,position,limit=8,priority=[]){
 const ready=id=>meshes.get(id)?.revision===(world.revisions.get(id)??0);
 const rank=new Map(priority.map((id,i)=>[id,i])),ids=[];
 for(const id of meshes.keys())if(world.editChunks.has(id)&&ready(id))ids.push({id,distance:Math.hypot(...id.split(':').map((v,i)=>(Number(v)+.5)*VOLUME_CHUNK-position[i])),rank:rank.get(id)??Infinity});
 ids.sort((a,b)=>a.rank-b.rank||a.distance-b.distance);
 const value=new Float32Array(8*limit);let i=0;
 for(const {id} of ids){const b=editedVolumeBounds(world,id);if(!b)continue;const cell=id.split(':').map(Number),min=[...b.min],max=[...b.max];
  // Expand across a boundary only when the corresponding physical
  // neighbours are installed. Otherwise do not punch a hole in the fallback.
  const lo=b.min.map(n=>Math.floor(n/VOLUME_CHUNK)),hi=b.max.map(n=>Math.floor(n/VOLUME_CHUNK));let complete=true;
  for(let z=lo[2];z<=hi[2];z++)for(let y=lo[1];y<=hi[1];y++)for(let x=lo[0];x<=hi[0];x++)if(!ready([x,y,z].join(':')))complete=false;
  if(!complete)for(let k=0;k<3;k++){min[k]=Math.max(min[k],cell[k]*VOLUME_CHUNK);max[k]=Math.min(max[k],(cell[k]+1)*VOLUME_CHUNK);}
  if(min.some((n,k)=>n>=max[k]))continue;
  value.set([...min,1,...max,1],i*8);if(++i>=limit)break;
 }
 return value;
}
// A stationary explorer can rotate the camera every frame without rebuilding
// identical excavation uniforms. Recompute immediately on any density edit,
// uploaded/evicted physical mesh, priority change, or physical movement.
// Cache exact static coverage only until the earliest pending mesh reaches
// its fade readiness time. Newly installed/evicted geometry invalidates by
// revision, so the continuous fallback cannot be cut prematurely.
export function createVolumeReadinessCut(compute,fade=400,inclusive=true){
 let prior=null;
 return (position,meshes,revision,now)=>{
  if(prior&&prior.meshes===meshes&&prior.revision===revision&&now>=prior.now&&now<prior.nextAt&&prior.position.every((v,i)=>v===position[i]))return prior.value;
  let nextAt=Infinity;
  const value=compute(position,id=>{const mesh=meshes.get(id);if(!mesh)return false;const at=mesh.installedAt+fade;if(inclusive?at<=now:at<now)return true;if(at>=now)nextAt=Math.min(nextAt,at);return false;});
  prior={position:[...position],meshes,revision,now,nextAt,value};return value;
 };
}
export function createEditedVolumeMaskCache(){
 let previous=null;
 return (world,meshes,position,geometryRevision,limit=8,priority=[])=>{
  const sequence=world.editSequence??0;
  if(previous&&previous.world===world&&previous.meshes===meshes&&previous.sequence===sequence&&previous.geometryRevision===geometryRevision&&previous.limit===limit&&previous.priority.length===priority.length&&previous.priority.every((id,i)=>id===priority[i])&&previous.position.every((v,i)=>v===position[i]))return previous.value;
  const value=readyEditedVolumeChunks(world,meshes,position,limit,priority);previous={world,meshes,sequence,geometryRevision,limit,priority:[...priority],position:[...position],value};return value;
 };
}
export const volumePreparedMouthGLSL=()=>`
uniform vec4 uEditedChunks[16];
float volumePreparedMouthCoverage(vec3 point){
 // A proven, fully installed near volume must also replace the coarse
 // globe over ordinary excavated pits, not just generated cave mouths.
 float coverage=uCut>35.?1.-smoothstep(max(0.,uCut-30.),uCut-8.,distance(point,uPlayer)):0.;
 for(int j=0;j<2;j++){vec4 cut=uMouthCuts[j];if(cut.w>35.)coverage=max(coverage,1.-smoothstep(cut.w-30.,cut.w+12.,distance(point,cut.xyz)));}
 for(int j=0;j<8;j++){vec4 low=uEditedChunks[j*2],high=uEditedChunks[j*2+1];if(low.w>.5&&all(greaterThanEqual(point,low.xyz))&&all(lessThanEqual(point,high.xyz)))coverage=1.;}
 return coverage;
}
`;
