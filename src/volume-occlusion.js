import {meshActorCoverage} from './building-mesh-renderer.js';
import {spriteCoverage} from './occlusion-mask.js';
import {sampledActorCoverage,surfaceOcclusionTarget,easeSurfaceOpacity} from './surface-occlusion.js';

// A shared view-depth ordering across world props and actors. The ground
// decals are physically on the floor, never drawn as standing obstacles.
export const volumeRenderDepth=(camera,projection,offset=0)=>10000+camera.far-projection.z+offset;
export function volumePropCoverage(prop,actor,projection,factor,avatar){
 const v=prop.view;
 if(!actor||!avatar||!v?.texture||prop.kind==='deposit'||prop.kind==='belt'||projection.z>=avatar.z||!(factor>0))return 0;
 const spans=(actor.occlusionSpans??[[-8,-31,8,0]]).map(s=>s.map(n=>n*avatar.scale));
 const dx=actor.x-v.x,dy=actor.y-v.y;
 if(Math.abs(dx)>v.displayWidth*.65+16*avatar.scale||dy>v.displayHeight*.4+31*avatar.scale||dy< -v.displayHeight-4*avatar.scale)return 0;
 if(v.gpuMesh){
  return meshActorCoverage(v,{x:v.x+dx/factor,y:v.y+dy/factor,occlusionSpans:spans.map(s=>s.map(n=>n/factor))});
 }
 const source=v.texture.getSourceImage(),mask=spriteCoverage(source);if(!mask)return 0;
 return sampledActorCoverage(spans,(x,y)=>{
  const u=Math.floor((dx+x)/v.scaleX+v.displayOriginX),w=Math.floor((dy+y)/v.scaleY+v.displayOriginY);
  return u>=0&&u<source.width&&w>=0&&w<source.height&&mask[w*source.width+u];
 },Math.max(.5,1.5*avatar.scale));
}
export function volumePropOpacity(prop,actor,projection,factor,avatar,dt){
 return easeSurfaceOpacity(prop.volumeOpacity??1,surfaceOcclusionTarget(volumePropCoverage(prop,actor,projection,factor,avatar)),dt);
}
