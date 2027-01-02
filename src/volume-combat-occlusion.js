import {captureVolumeVisibilityLens,volumeVisibilityLensCompatible} from './volume-visibility-lens.js';
import {vlength,vsub,vadd,vscale,vdot} from '../shared/simulation/planet-volume.js';
import {volumeCameraPointVisible} from './volume-surface-depth.js';
// Overlay lines and UI do not have a terrain depth attachment. In the
// physical interior camera, check their actual camera ray as well as mesh
// readiness. The optional old cut comparison retains its visual aperture.
export function createVolumeCombatOcclusion(world,{ray=volumeCameraPointVisible,maxRays=144}={}){
 let camera=null,pose=null,revision=-1,time=0,budget=0,cache=new Map(),sampled=0,blocked=0,limited=0;
 const changed=(a,b,lens)=>!a||vlength(vsub(a.eye,b.eye))>1.8||vdot(a.view,b.view)<.99985||Math.abs(a.scale-b.scale)>1.5||!volumeVisibilityLensCompatible(a.lens,lens);
 function begin(next,rev,clock){
  camera=next;time=clock;budget=maxRays;sampled=blocked=limited=0;
  if(!next?.interior){cache.clear();pose=null;return;}
  const lens=captureVolumeVisibilityLens(next);if(changed(pose,next,lens)||revision!==rev){cache.clear();pose={eye:[...next.eye],view:[...next.view],scale:next.scale,lens};revision=rev;}
  if(cache.size>1200)cache.clear();
 }
 function visible(point){
  if(!camera?.interior)return true;
  const key=point.map(v=>Math.round(v)).join(':'),prior=cache.get(key);
  if(prior&&time-prior.time<100)return prior.visible;
  if(budget<=0){limited++;return false;}
  budget--;sampled++;const visible=ray(world,camera,point);if(!visible)blocked++;
  cache.set(key,{time,visible});return visible;
 }
 return {begin,visible,segment(a,b){return visible(a)&&visible(b)&&visible(vscale(vadd(a,b),.5));},get metrics(){return {sampled,blocked,limited,cached:cache.size};}};
}
