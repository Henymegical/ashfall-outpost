import {VOLUME_VOXEL,volumeDepth,volumeChunkKey,sampleVolumeDensity,vscale} from '../shared/simulation/planet-volume.js';
import {volumeSurfaceSupportPoint} from '../shared/simulation/volume-surface.js';
import {createVolumeFootprintIndex,VOLUME_GRID_CELL} from '../shared/simulation/volume-grid.js';
import {propId} from '../shared/simulation/world.js';

// Reserve a fully generated band outside the widest zoom, with a second
// guard band for moving/rotating camera and asynchronous worker latency.
const smooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
export const VOLUME_NATURE_MIN_RADIUS=2450,VOLUME_NATURE_MAX_RADIUS=3400;
export function volumeNatureRange(width,height){
 const aspect=Math.max(1,Math.min(3.5,(width||1280)/(height||720))),halfHeight=1150*Math.tan(55*Math.PI/360);
 const diagonal=Math.hypot(halfHeight*aspect,halfHeight/Math.sin(Math.PI/4));
 const preload=Math.min(VOLUME_NATURE_MAX_RADIUS,Math.max(VOLUME_NATURE_MIN_RADIUS,Math.ceil((diagonal*1.22+850)/100)*100));
 return {preload,fadeStart:preload-760,fadeEnd:preload-350,prepare:preload-150};
}
export function volumeNatureRadius(width,height){return volumeNatureRange(width,height).preload;}
export function volumeHorizonFade(facing){return smooth((facing+20)/100);}
export function volumeDistanceFade(distance,start,end){return 1-smooth((distance-start)/Math.max(1,end-start));}
export function volumeNatureOpacity(age,distance,range=null){
 const birthDuration=180+300*smooth((distance-120)/380);return smooth(age/birthDuration)*(range?volumeDistanceFade(distance,range.fadeStart,range.fadeEnd):1);
}
export const volumeRetirementOpacity=(alpha,age)=>alpha*(1-smooth(age/480));
export function volumeEaseVisibility(current,target,dt){return current+(target-current)*(1-Math.exp(-Math.max(0,dt)/115));}

// The same eased cross-section controls every surface presentation layer.
export const volumeSurfaceFade=cut=>1-smooth((cut-.08)/.86);
// The ground cross-section may still be transitioning under a solid roof.
// Exterior sprites, glow and dust must not float through it as ghosts.
// Gentle overlap at the brow, then a continuous earlier exterior fade.
export const volumeExteriorFade=cut=>volumeSurfaceFade(cut)*(1-smooth((cut-.25)/.50));

// Only edits which can affect an exposed surface support sample require
// nature resynchronisation. Deep cave mining never invalidates the region.
export const volumeEditsAffectNature=(world,nodes)=>nodes.some(node=>volumeDepth(world,vscale(node,VOLUME_VOXEL))<=60);
export function volumeUnsupportedNature(world,props,dirty){
 const chunks=new Set(dirty),out=[];
 for(const p of props){if(!p.volumeNatural||p.kind==='deposit')continue;
  const sample=p.volumeSupportSample??=volumeSurfaceSupportPoint(world,p);
  if(sample&&chunks.has(volumeChunkKey(sample))&&sampleVolumeDensity(world,sample)<0)out.push(p);
 }
 return out;
}
export function filterVolumeNature(props,overrides,units){
 const construction=createVolumeFootprintIndex(units),found=new Map();
 for(const p of props){const id=propId(p),hp=overrides.get(id);
  if(found.has(id)||hp===0||p.volumeNatural&&(p.w===VOLUME_GRID_CELL&&p.h===VOLUME_GRID_CELL?construction.at(p):construction.some(p)))continue;
  found.set(id,hp!==undefined?{...p,hp}:p);
 }
 return [...found.values()];
}
export const volumeNatureRequestCurrent=(state,data)=>data.token===state.natureToken&&data.revision===state.natureGeometryRevision&&state.natureRegion==='surface';
