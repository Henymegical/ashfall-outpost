import {PARTICLE_KIND as K,PARTICLE_SOURCE,VOLUME_PARTICLE_LIMIT,VOLUME_PARTICLE_STRIDE} from './volume-particle-pool.js';
import {vadd,vsub,vscale,vlength} from '../shared/simulation/planet-volume.js';

// A purely cosmetic, bounded pixel-art plume between the visible yard and
// animated expedition model. Analytic samples use authoritative animation
// time, so a slow frame cannot disconnect the luminous trail from the model.
// No engine, propulsion, trajectory or engineering simulation is involved.
export const VOLUME_DEPARTURE_PLUME_LIMIT=48;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export function packVolumeDeparturePlume({ground,craft,frame,elapsed=0,active=false},target,offset=0){
 if(!active||!ground||!craft||!frame||!target)return 0;
 const space=Math.max(0,Math.floor(target.length/VOLUME_PARTICLE_STRIDE)-offset),limit=Math.min(VOLUME_DEPARTURE_PLUME_LIMIT,space);if(!limit)return 0;
 const gap=vlength(vsub(craft,ground)),length=Math.min(118,Math.max(3,gap-2)),time=elapsed*.001;
 let count=0;const at=(base,radial,angle,spread)=>vadd(vadd(vadd(base,vscale(frame.up,radial)),vscale(frame.right,Math.cos(angle)*spread)),vscale(frame.forward,Math.sin(angle)*spread));
 const put=(point,color,size,opacity,kind,age,seed)=>{if(count>=limit)return;const i=(offset+count++)*VOLUME_PARTICLE_STRIDE;target[i]=point[0];target[i+1]=point[1];target[i+2]=point[2];target[i+3]=color[0];target[i+4]=color[1];target[i+5]=color[2];target[i+6]=size;target[i+7]=opacity;target[i+8]=kind;target[i+9]=age;target[i+10]=seed;target[i+11]=0;};
 // Broad, tapering soft condensate; substantially more readable than sparse
 // sparks at high altitude but restrained and still depth-tested.
 for(let i=0;i<22;i++){const t=(i+.6)/22,depth=length*t,angle=i*2.39996-time*1.7,spread=(4+23*t)*(.7+.3*Math.sin(i*2.1+time*2.7));put(at(craft,-depth,angle,spread),[.78-.18*t,.63-.10*t,.48+.08*t],14+19*t,.72*(1-.46*t),K.smoke,t,i*.713);}
 // Dust at the actual ground is prominent at start, then dissipates. The
 // samples never follow the camera, and the number remains fixed.
 const dust=clamp(1-gap/175,0,1);
 for(let i=0;i<10&&dust>.035;i++){const t=i/10,angle=i*2.39996+time*.6,spread=16+t*40+Math.min(gap,100)*.1;put(at(ground,3+9*t,angle,spread),[.65,.53,.44],23+10*t,.7*dust*(1-.35*t),K.smoke,t,i*.829);}
 // Bright, compact core and hot glints travel just below the visible model.
 for(let i=0;i<16;i++){const t=(i+.35)/16,depth=Math.min(length,42+gap*.1)*t,angle=i*2.39996+time*5,spread=(1.8+9*t)*(.68+.32*Math.sin(i*1.72+time*4));put(at(craft,-depth,angle,spread),i%3===0?[1.4,1.3,1.08]:[1.4,.91,.46],10+10*t,.94*(1-.35*t),i%3===0?K.ion:K.ember,t,i*.618);}
 return count;
}
export function mergeVolumeDeparturePlume(batch,plume,buffer,ids){
 if(!plume?.active)return batch;
 const maxBase=Math.max(0,VOLUME_PARTICLE_LIMIT-VOLUME_DEPARTURE_PLUME_LIMIT),base=Math.min(batch.count,maxBase);let caveCount=base===batch.count?batch.caveCount:0;if(base!==batch.count)for(let i=0;i<base;i++)caveCount+=batch.data[i*VOLUME_PARTICLE_STRIDE+11]===1?1:0;
 buffer.set(batch.data.subarray(0,base*VOLUME_PARTICLE_STRIDE),0);ids.set(batch.sourceIds.subarray(0,base),0);
 const n=packVolumeDeparturePlume(plume,buffer,base);ids.fill(PARTICLE_SOURCE.departure,base,base+n);const count=base+n;
 return {data:buffer.subarray(0,count*VOLUME_PARTICLE_STRIDE),sourceIds:ids.subarray(0,count),count,caveCount,surfaceCount:count-caveCount,plumeCount:n};
}
