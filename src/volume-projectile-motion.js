import {vadd,vsub,vscale,vlength} from '../shared/simulation/planet-volume.js';
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
export function volumeVisualProjectile(previous,shot,now,interval=50){
 if(previous&&vlength(vsub(previous.to,shot.position))<.001)return previous;
 const from=previous?sampleVolumeProjectile(previous,now):[...shot.prev];
 return {from,to:[...shot.position],at:now,interval:clamp(interval||50,20,100)};
}
export function sampleVolumeProjectile(motion,now){return vadd(motion.from,vscale(vsub(motion.to,motion.from),clamp((now-motion.at)/motion.interval,0,1)));}
