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

// A loaded physical entrance replaces the coarse globe locally. The globe
// cannot remain as an opaque plug over a deeper, fully prepared mouth.
export const volumePreparedMouthGLSL=()=>`
float volumePreparedMouthCoverage(vec3 point){
 float coverage=0.;
 for(int j=0;j<2;j++){vec4 cut=uMouthCuts[j];if(cut.w>35.)coverage=max(coverage,1.-smoothstep(cut.w-30.,cut.w+12.,distance(point,cut.xyz)));}
 return coverage;
}
`;
