import {captureVolumeVisibilityLens,volumeVisibilityLensCompatible} from './volume-visibility-lens.js';
import {vadd,vsub,vscale,vnorm,vlength,vdot,sampleVolumeDensity} from '../shared/simulation/planet-volume.js';
import {planetTangentBasis} from '../shared/simulation/planet-camera.js';
import {volumeCameraPointVisible,volumeFaunaVisualSupport} from './volume-surface-depth.js';

// A rendered body is not a camera-facing infinite sheet. Anchor interpolated
// feet to nearby real air, without changing collision or authority position.
export function volumeFaunaArtAnchor(world,point,maxLift=18,density=sampleVolumeDensity){
 const lifted=volumeFaunaVisualSupport(world,point,maxLift,density);
 return {lift:vlength(vsub(lifted,point)),valid:density(world,lifted)<-.25};
}
export function volumeFaunaBodySamples(point,camera,radius){
 const up=vnorm(point),rightProjected=vsub(camera.right,vscale(up,vdot(camera.right,up))),right=vlength(rightProjected)>.01?vnorm(rightProjected):planetTangentBasis(point).right;
 const mid=vadd(point,vscale(up,Math.max(7,radius*.7))),edge=Math.max(3,radius*.65),top=Math.min(36,Math.max(15,radius*1.6));
 return [mid,vadd(point,vscale(up,top)),vadd(mid,vscale(right,edge)),vadd(mid,vscale(right,-edge)),vadd(point,vscale(up,3))];
}
export function volumeFaunaPhysicalVisible(world,camera,point,radius,ray=volumeCameraPointVisible,density=sampleVolumeDensity){
 return volumeFaunaBodySamples(point,camera,radius).some(p=>density(world,p)<0&&ray(world,camera,p));
}
// Check the small physical body only in the real interior camera. The DEV
// section intentionally exposes removed roof geometry; its logic is separate.
// A strict cache/budget prevents expensive per-sprite ray bursts while turning.
export function createVolumeFaunaVisibility(world,{maxChecks=12,maxRays=20,maxMs=2,clock=()=>performance.now(),ray=volumeCameraPointVisible,density=sampleVolumeDensity}={}){
 const cache=new WeakMap();let camera=null,lens=null,revision=0,time=0,budget=0,rayBudget=0,started=0,sampled=0,rays=0,hidden=0,limited=0;
 function valid(record,point,radius,loose=false){return record&&record.revision===revision&&volumeVisibilityLensCompatible(record.lens,lens,loose)&&record.radius===radius&&time-record.time<(loose?180:125)&&vlength(vsub(record.point,point))<(loose?5:3)&&vlength(vsub(record.eye,camera.eye))<(loose?8:4)&&vdot(record.view,camera.view)>(loose?.997:.9994)&&Math.abs(record.scale-camera.scale)<(loose?12:7);}
 return {begin(c,rev,now){camera=c;lens=captureVolumeVisibilityLens(c);revision=rev;time=now;budget=maxChecks;rayBudget=maxRays;started=clock();sampled=rays=hidden=limited=0;},visible(key,point,radius,depthReady=false){
  if(!camera?.interior)return true;const old=cache.get(key);if(valid(old,point,radius))return old.visible;
  // Only a still-near cached visible body may defer to an available physical
  // depth pass. Never revive a hidden body or reuse across a terrain edit.
  const defer=()=>Boolean(depthReady&&old?.visible&&valid(old,point,radius,true));
  if(budget<=0||rayBudget<=0||sampled>0&&clock()-started>=maxMs){limited++;return defer();}
  budget--;sampled++;let visible=false;for(const p of volumeFaunaBodySamples(point,camera,radius)){if(density(world,p)>=0)continue;if(rayBudget<=0||rays>0&&clock()-started>=maxMs){limited++;return defer();}rayBudget--;rays++;if(ray(world,camera,p)){visible=true;break;}}if(!visible)hidden++;
  cache.set(key,{point:[...point],radius,eye:[...camera.eye],view:[...camera.view],scale:camera.scale,lens,revision,time,visible});return visible;
 },get metrics(){return {sampled,rays,hidden,limited};}};
}
