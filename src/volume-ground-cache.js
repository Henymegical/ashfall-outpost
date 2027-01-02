import {VOLUME_CHUNK,VOLUME_VOXEL,vnorm,vlength,vscale} from '../shared/simulation/planet-volume.js';

// The accurate building/prop ground ray starts 80 above and can travel 360
// units down the same radial. Include every chunk intersecting a padded
// bounding prism (including lattice neighbours and footprint edges), not
// just the chunk containing the previously found surface. This deliberately
// over-invalidates local edits rather than ever caching a stale ground hit.
export function volumeGroundDependencyChunks(base,halfExtent=0){
 if(!base)return [];
 const n=vnorm(base),r=vlength(base),a=vscale(n,r+80),b=vscale(n,r-280),pad=Math.max(0,halfExtent)+VOLUME_VOXEL;
 const lo=a.map((v,i)=>Math.floor((Math.min(v,b[i])-pad)/VOLUME_CHUNK)),hi=a.map((v,i)=>Math.floor((Math.max(v,b[i])+pad)/VOLUME_CHUNK)),ids=[];
 for(let z=lo[2];z<=hi[2];z++)for(let y=lo[1];y<=hi[1];y++)for(let x=lo[0];x<=hi[0];x++)ids.push(x+':'+y+':'+z);
 return ids;
}
export function createVolumeGroundCache(max=3000){
 const entries=new Map(),byChunk=new Map(),propEntries=new WeakMap(),metrics={hits:0,misses:0,invalidated:0,evicted:0};let serial=0;
 function remove(key){const e=entries.get(key);if(!e)return false;e.alive=false;entries.delete(key);for(const chunk of e.chunks){const keys=byChunk.get(chunk);if(keys){keys.delete(key);if(!keys.size)byChunk.delete(chunk);}}return true;}
 function get(key,base,halfExtent,compute){
   const old=entries.get(key);if(old){metrics.hits++;return old;}
   metrics.misses++;const point=compute(),chunks=volumeGroundDependencyChunks(base,halfExtent),e={point,chunks,revision:++serial,alive:true};entries.set(key,e);
   for(const chunk of chunks){let keys=byChunk.get(chunk);if(!keys)byChunk.set(chunk,keys=new Set());keys.add(key);}
   if(entries.size>max){remove(entries.keys().next().value);metrics.evicted++;}
   return e;
 }
 return {
  get,
  getProp(prop,base,compute){
   const old=propEntries.get(prop),{kind,x,y,w,h}=prop;
   if(old?.entry.alive&&old.kind===kind&&old.x===x&&old.y===y&&old.w===w&&old.h===h){metrics.hits++;return old.entry;}
   const entry=get(kind+':'+x+':'+y+':'+w+':'+h,base,Math.max(w??0,h??0)*.5,compute);
   propEntries.set(prop,{kind,x,y,w,h,entry});return entry;
  },
  invalidate(dirty){
   const keys=new Set();for(const id of dirty)for(const key of byChunk.get(id)??[])keys.add(key);
   for(const key of keys)if(remove(key))metrics.invalidated++;
   return keys.size;
  },
  clear(){metrics.invalidated+=entries.size;for(const e of entries.values())e.alive=false;entries.clear();byChunk.clear();},
  get size(){return entries.size;},
  get metrics(){return {...metrics,size:entries.size,dependencyChunks:byChunk.size};}
 };
}
