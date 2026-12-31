import {vadd,vsub,vscale,vlength} from '../shared/simulation/planet-volume.js';
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
export function volumeVisualProjectile(previous,shot,now,interval=50){
 if(previous&&vlength(vsub(previous.to,shot.position))<.001)return previous;
 const from=previous?sampleVolumeProjectile(previous,now):[...shot.prev];
 const path=shot.path?.length>1?[from,...shot.path.slice(1).map(p=>[...p])]:null;
 return {from,to:[...shot.position],path,at:now,interval:clamp(interval||50,20,100)};
}
export function sampleVolumeProjectile(motion,now){
 const t=clamp((now-motion.at)/motion.interval,0,1);
 if(motion.path){const n=motion.path.length-1,i=Math.min(n-1,Math.floor(t*n)),a=motion.path[i],b=motion.path[i+1];return vadd(a,vscale(vsub(b,a),t*n-i));}
 return vadd(motion.from,vscale(vsub(motion.to,motion.from),t));
}
