import {vnorm,vadd,vscale,vdot,vsub,vlength,sampleVolumeDensity} from '../shared/simulation/planet-volume.js';
// CPU counterpart for the separate Phaser render context. Only true rock
// is queried; no visibility test uses the camera. A bounded budget avoids
// raycasting once per sprite each frame. Surface art fades to the cached
// estimate rather than popping when a sample is updated.
export function volumeTerrainStarExposure(world,point,star,height=12){
 const up=vnorm(point),horizon=vdot(up,star);if(horizon<.035)return 1;
 const origin=vadd(point,vscale(up,height));
 // Spacing increases with distance; local steep slopes get dense samples.
 // The planet curves away, so high solar elevation needs fewer samples.
 const max=horizon>.45?210:580;
 for(let t=8;t<=max;t+=t<75?12:30){if(sampleVolumeDensity(world,vadd(origin,vscale(star,t)))>4)return 0;}
 return 1;
}
export function createVolumeStarExposure(world){
 const cache=new WeakMap();let budget=0,star=null,revision=0,active=false,origin=null,start=0,metrics={sampled:0,used:0};
 return {begin(position,direction,worldRevision,enabled){origin=position;star=direction;revision=worldRevision;active=enabled&&vdot(vnorm(position),direction)>.045;budget=10;start=performance.now();metrics={sampled:0,used:0};},get metrics(){return metrics;},sample(key,point,height=12){
  if(!active||!key||vlength(vsub(point,origin))>720)return 1;
  let e=cache.get(key);const changed=!e||e.revision!==revision||vlength(vsub(e.point,point))>15||vdot(e.star,star)<.9994;
  if(changed&&budget>0&&performance.now()-start<1.4){budget--;metrics.sampled++;const target=volumeTerrainStarExposure(world,point,star,height);e={point:[...point],star:[...star],revision,target,value:e?.value??1};cache.set(key,e);}
  if(!e)return 1;metrics.used++;e.value+=Math.max(-.10,Math.min(.10,e.target-e.value));return Math.round(e.value*20)/20;
 }};
}
