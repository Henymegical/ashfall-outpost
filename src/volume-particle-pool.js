// Cosmetic particles never enter the match, save, collision, or network.
// One bounded structure-of-arrays pool, one packed buffer; no allocations
// per live mote. Priority 3 mining/action can evict lower priority motes,
// while ambient air can never evict a gameplay-relevant visual.
export const VOLUME_PARTICLE_LIMIT=768;
export const PARTICLE_KIND=Object.freeze({dust:0,spore:1,spark:2,smoke:3,chip:4,ember:5,ion:6,pollen:7});
export const PARTICLE_SOURCE=Object.freeze({air:1,drill:2,furnace:3,generator:4,lamp:5,core:6,'surface-flora':7,'cave-flora':8,footstep:9,fauna:10,mining:11,'mining-impact':12,departure:13,'head-impact':14});
const STRIDE=12;
export const VOLUME_PARTICLE_STRIDE=STRIDE;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
export function particleRandom(seed){
 let x=seed>>>0;
 return ()=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x/4294967296;};
}
export function createVolumeParticlePool(capacity=VOLUME_PARTICLE_LIMIT){
 capacity=Math.max(1,Math.min(VOLUME_PARTICLE_LIMIT,Math.floor(capacity)));
 const p=new Float32Array(capacity*3),v=new Float32Array(capacity*3),a=new Float32Array(capacity*3),rgb=new Float32Array(capacity*3),ages=new Float32Array(capacity),life=new Float32Array(capacity),size=new Float32Array(capacity),opacity=new Float32Array(capacity),kind=new Uint8Array(capacity),priority=new Uint8Array(capacity),layer=new Uint8Array(capacity),source=new Uint8Array(capacity),packed=new Float32Array(capacity*STRIDE),sourceIds=new Uint8Array(capacity);
 const slots=new Int16Array(capacity),free=new Int16Array(capacity);let freeCount=capacity,count=0,spawned=0,dropped=0,evicted=0;
 for(let i=0;i<capacity;i++)free[i]=capacity-1-i;
 function remove(index){const slot=slots[index];slots[index]=slots[--count];free[freeCount++]=slot;}
 function spawn(s){
  if(!s||!(s.life>0)||!(s.size>0)||s.position?.length!==3||s.velocity?.length!==3||!s.position.every(Number.isFinite)||!s.velocity.every(Number.isFinite)||s.acceleration&&(!s.acceleration.every(Number.isFinite)||s.acceleration.length!==3)||s.color&&(!s.color.every(Number.isFinite)||s.color.length!==3))return false;
  const level=clamp(s.priority??0,0,3);
  if(!freeCount){let best=-1,bestPriority=level,bestAge=-1;
   for(let i=0;i<count;i++){const j=slots[i],q=priority[j],age=ages[j]/life[j];if(q<bestPriority||(best>=0&&q===bestPriority&&age>bestAge)){best=i;bestPriority=q;bestAge=age;}}
   if(best<0){dropped++;return false;}remove(best);evicted++;
  }
  const i=free[--freeCount],j=i*3;slots[count++]=i;for(let k=0;k<3;k++){p[j+k]=s.position[k];v[j+k]=s.velocity[k];a[j+k]=s.acceleration?.[k]??0;rgb[j+k]=clamp(s.color?.[k]??1,0,1.6);}
  ages[i]=0;life[i]=Math.min(14,s.life);size[i]=Math.min(35,s.size);opacity[i]=clamp(s.opacity??1,0,1);kind[i]=s.kind??0;priority[i]=level;layer[i]=s.cave?1:0;source[i]=s.sourceId??0;spawned++;return true;
 }
 function advance(dt){
  dt=clamp(dt,0,.1);
  for(let n=count-1;n>=0;n--){const i=slots[n],j=i*3;ages[i]+=dt;if(ages[i]>=life[i]){remove(n);continue;}
   for(let k=0;k<3;k++){v[j+k]+=a[j+k]*dt;p[j+k]+=v[j+k]*dt;}
  }
 }
 function pack(origin,range=1150){
  let used=0,caveCount=0;const range2=range*range;
  for(let n=0;n<count;n++){const i=slots[n],j=i*3,dx=p[j]-origin[0],dy=p[j+1]-origin[1],dz=p[j+2]-origin[2],d2=dx*dx+dy*dy+dz*dz;if(d2>range2)continue;
   const t=ages[i]/life[i],fade=Math.min(1,t*9)*Math.min(1,(1-t)*3.2),dist=Math.sqrt(d2),lod=1-clamp((dist-range*.72)/(range*.28),0,1),k=used++*STRIDE;
   packed[k]=p[j];packed[k+1]=p[j+1];packed[k+2]=p[j+2];packed[k+3]=rgb[j];packed[k+4]=rgb[j+1];packed[k+5]=rgb[j+2];packed[k+6]=size[i]*(kind[i]===PARTICLE_KIND.smoke?1+t*1.6:1);packed[k+7]=opacity[i]*fade*lod;packed[k+8]=kind[i];packed[k+9]=t;packed[k+10]=i*.61803398875;packed[k+11]=layer[i];sourceIds[used-1]=source[i];caveCount+=layer[i];
  }
  return {data:packed.subarray(0,used*STRIDE),sourceIds:sourceIds.subarray(0,used),count:used,caveCount,surfaceCount:used-caveCount};
 }
 return {spawn,advance,pack,clear(){while(count)remove(count-1);},get metrics(){return {capacity,count,spawned,dropped,evicted};}};
}
// A token bucket, not one emitter's frame rate times the number of machines.
export function createParticleEmissionBudget(rate=90,burst=18){
 let tokens=burst;
 return {advance(dt){tokens=Math.min(burst,tokens+clamp(dt,0,.25)*rate);},take(n=1){n=Math.min(n,Math.floor(tokens));tokens-=n;return n;},get remaining(){return tokens;}};
}
