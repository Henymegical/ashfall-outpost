import {VOLUME_CHUNK} from '../shared/simulation/planet-volume.js';
const clamp=v=>Math.max(0,Math.min(1,Number(v)||0));
// Neighbor readiness is measured from installed geometry, not an arbitrary
// radius around the player. The same edge descriptor is shared by the color
// and Phaser depth passes; no extra GPU mesh, draw call or texture.
export function volumeLodSeam(id,ready){
 const cell=id.split(':').map(Number),min=cell.map(v=>v*VOLUME_CHUNK),low=[],high=[];
 for(let i=0;i<3;i++){const a=[...cell],b=[...cell];a[i]--;b[i]++;low.push(1-clamp(ready(a.join(':'))));high.push(1-clamp(ready(b.join(':'))));}
 return {min,low,high};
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
export function readyEditedVolumeChunks(world,meshes,position,limit=8){
 // Only complete matching geometry may suppress the old unedited globe.
 // Exact cell coordinates avoid cutting an unloaded neighbouring chunk.
 const ids=[...meshes.keys()].filter(id=>world.editChunks.has(id)&&meshes.get(id)?.revision===(world.revisions.get(id)??0));
 ids.sort((a,b)=>{const d=id=>Math.hypot(...id.split(':').map((v,i)=>(Number(v)+.5)*VOLUME_CHUNK-position[i]));return d(a)-d(b);});
 const value=new Float32Array(4*limit);for(let i=0;i<Math.min(limit,ids.length);i++)value.set([...ids[i].split(':').map(Number),1],i*4);return value;
}
export const volumePreparedMouthGLSL=()=>`
uniform vec4 uEditedChunks[8];
float volumePreparedMouthCoverage(vec3 point){
 // A proven, fully installed near volume must also replace the coarse
 // globe over ordinary excavated pits, not just generated cave mouths.
 float coverage=uCut>35.?1.-smoothstep(max(0.,uCut-30.),uCut-8.,distance(point,uPlayer)):0.;
 for(int j=0;j<2;j++){vec4 cut=uMouthCuts[j];if(cut.w>35.)coverage=max(coverage,1.-smoothstep(cut.w-30.,cut.w+12.,distance(point,cut.xyz)));}
 vec3 cell=floor(point/${VOLUME_CHUNK}.);
 for(int j=0;j<8;j++){vec4 edited=uEditedChunks[j];if(edited.w>.5&&all(equal(cell,edited.xyz)))coverage=1.;}
 return coverage;
}
`;
