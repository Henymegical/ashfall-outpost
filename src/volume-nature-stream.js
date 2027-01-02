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

// One optical context for a frame, rather than a camera copy for every prop.
// This is only a preload decision; the actual render/depth test is unchanged.
export function volumeNaturePreparation(camera,position,zoom,range){
 const limit=range?.prepare??2300,px=position[0],py=position[1],pz=position[2];
 const dist=p=>Math.hypot(p[0]-px,p[1]-py,p[2]-pz);
 if(!camera)return {limit,distance:dist,visible:(p,d=dist(p))=>d<420};
 const {eye,view,right,up,width,height,near,far,distance}=camera,blend=camera.perspective??1,scale=camera.scale*(580/1150)/Math.max(.01,zoom),base=distance*(1-blend);
 return {limit,distance:dist,visible(p,d=dist(p)){
  if(d<420)return true;if(d>limit)return false;
  const x=p[0]-eye[0],y=p[1]-eye[1],z=p[2]-eye[2],depth=x*view[0]+y*view[1]+z*view[2];if(depth<=near||depth>far)return false;
  const s=scale/(base+depth*blend),sx=width/2+(x*right[0]+y*right[1]+z*right[2])*s,sy=height/2-(x*up[0]+y*up[1]+z*up[2])*s;
  if(!(sx>=-210&&sx<=width+210&&sy>=-210&&sy<=height+210))return false;
  const len=Math.hypot(p[0],p[1],p[2]),inv=len>1e-8?1/len:0;
  return len>1e-8?(-x*(p[0]*inv)-y*(p[1]*inv)-z*(p[2]*inv))>=-60:-z>=-60;
 }};
}
// Compute distance keys once, not repeatedly in the O(n log n) comparator.
export function sortVolumeNatureQueue(queue,point,position){
 const px=position[0],py=position[1],pz=position[2];
 const ranked=queue.map(p=>{const q=point(p),x=q[0]-px,y=q[1]-py,z=q[2]-pz;return {p,dist:x*x+y*y+z*z};});ranked.sort((a,b)=>a.dist-b.dist);
 for(let i=0;i<ranked.length;i++)queue[i]=ranked[i].p;return queue;
}
export function volumeNatureViewChanged(previous,camera){
 if(!previous||!camera)return previous!==camera;
 return Math.abs(previous.yaw-camera.yaw)>.055||Math.abs(previous.pitch-camera.pitch)>.055||Math.abs(previous.distance-camera.distance)>16||previous.width!==camera.width||previous.height!==camera.height;
}
// A scan can be expensive even when no object is eligible for creation. Retain
// the cursor across frame slices and enforce the budget for rejected rows too.
export function scanVolumeNatureQueue(queue,cursor,{valid,point,preparation,create,now=()=>performance.now(),maxRows=384,maxCreates=12,maxMs=4}){
 const started=now();let i=Math.min(cursor,queue.length),examined=0,created=0;
 while(i<queue.length){
  if(examined>=maxRows||created>=maxCreates||((examined&31)===0&&examined>0&&now()-started>=maxMs))return {cursor:i,complete:false,examined,created};
  const p=queue[i];examined++;
  if(!valid(p)){queue.splice(i,1);continue;}
  const q=point(p),dist=preparation.distance(q);if(dist>preparation.limit)break;
  if(!preparation.visible(q,dist)){i++;continue;}
  queue.splice(i,1);create(p);created++;
  if(now()-started>=maxMs)return {cursor:i,complete:false,examined,created};
 }
 return {cursor:0,complete:true,examined,created};
}
