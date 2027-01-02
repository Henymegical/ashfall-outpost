import {vnorm,vadd,vscale,vdot,vsub,vlength,sampleVolumeDensity,createVolumeClearanceSampler} from '../shared/simulation/planet-volume.js';
import {volumeShadowDistanceWeight} from './volume-star-shadow-map.js';
import {volumeStarLocalShadowFade} from './volume-star-visual.js';
import {volumeDistanceMemo} from '../shared/simulation/volume-spatial-memo.js';
// CPU counterpart for the separate Phaser render context. Only true rock
// is queried; no visibility test uses the camera. A bounded budget avoids
// raycasting once per sprite each frame. Surface art fades to the cached
// estimate rather than popping when a sample is updated.
export function volumeTerrainStarExposure(world,point,star,height=12,density=sampleVolumeDensity){
 const up=vnorm(point),horizon=vdot(up,star);if(horizon<.035)return 1;
 const origin=vadd(point,vscale(up,height)),sample=createVolumeClearanceSampler(world,density);
 // Spacing increases with distance; local steep slopes get dense samples.
 // The planet curves away, so high solar elevation needs fewer samples.
 const max=horizon>.45?210:580;
 for(let t=8;t<=max;t+=t<75?12:30){if(sample(vadd(origin,vscale(star,t)))>4)return 0;}
 return 1;
}
export function createVolumeStarExposure(world,{trace=volumeTerrainStarExposure,clock=()=>performance.now()}={}){
 const cache=new WeakMap();let budget=0,star=null,revision=0,active=false,strength=0,origin=null,start=0,frame=0,dt=16,metrics={sampled:0,used:0};
 return {begin(position,direction,worldRevision,enabled,delta=16){origin=position;star=direction;revision=worldRevision;strength=typeof enabled==='number'?Math.max(0,Math.min(1,enabled||0)):enabled?1:0;active=strength>0;budget=10;start=clock();frame++;dt=Math.max(0,Math.min(100,Number.isFinite(delta)?delta:16));metrics={sampled:0,used:0};},get metrics(){return metrics;},sample(key,point,height=12){
  const distance=origin?volumeDistanceMemo(point,origin):Infinity,fade=active?volumeShadowDistanceWeight(distance,true)*strength*volumeStarLocalShadowFade(point,star):0;if(!active||!key||fade<=0)return 1;
  let e=cache.get(key);if(e?.frame===frame)return fade===1?e.quantized:1-(1-e.quantized)*fade; // same object can be presented by two render paths
  let changed=!e||e.revision!==revision||vlength(vsub(e.point,point))>15||vdot(e.star,star)<.9994||Math.abs(e.height-height)>2;
  if(changed&&budget>0&&clock()-start<1.4){budget--;metrics.sampled++;const target=trace(world,point,star,height);e={point:[...point],star:[...star],height,revision,target,value:e?.value??1,frame:-1,quantized:1};cache.set(key,e);changed=false;}
  if(!e)return 1;metrics.used++;
  // If a large time scrub, movement or real excavation invalidates a sample
  // before the bounded budget can refresh it, fade the stale darkness toward
  // neutral. The blend depends on simulated elapsed display time, not FPS.
  const target=changed?1:e.target;e.value+=(target-e.value)*(1-Math.exp(-dt/120));e.frame=frame;e.quantized=Math.round(e.value*20)/20;return fade===1?e.quantized:1-(1-e.quantized)*fade;
 }};
}
