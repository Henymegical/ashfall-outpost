import {surfaceMaterialPlan,surfaceMaterialBytes} from './surface-material-bake.js';
export const MAX_SURFACE_PREP_BYTES=24*1024*1024,MAX_SURFACE_PREP_TILES=2;
// One worker, one active bake, up to two ready tiles. The moving player's
// actual needed window is the only queue. Stale results never accumulate.
export function createSurfaceMaterialPrep(terrain,{makeWorker=()=>new Worker(new URL('./surface-material-worker.js',import.meta.url),{type:'module'}),capacity=MAX_SURFACE_PREP_BYTES,maxTiles=MAX_SURFACE_PREP_TILES}={}){
 let worker=null,disabled=false,pending=null,wanted=new Map(),sequence=0,bytes=0,disposed=false;
 const ready=new Map(),metrics={completed:0,used:0,discarded:0,maxReadyBytes:0,workerMs:[],uploadMs:[],syncMs:[],lastComparison:null};
 const drop=(key)=>{const entry=ready.get(key);if(!entry)return;bytes-=entry.pixels.byteLength;ready.delete(key);metrics.discarded++;};
 const fail=()=>{disabled=true;worker?.terminate();worker=null;pending=null;for(const k of [...ready.keys()])drop(k);};
 const pump=()=>{
  if(disposed||disabled||pending||ready.size>=maxTiles)return;
  const next=[...wanted.values()].find(c=>!ready.has(c.plan.key)&&surfaceMaterialBytes(c.plan)<=capacity-bytes);if(!next)return;
  try{
   if(!worker){
    worker=makeWorker();worker.onerror=fail;
    worker.onmessage=({data})=>{
     if(disposed||!pending||pending.token!==data.token)return;
     const job=pending;pending=null;
     if(data.error){fail();return;}
     if(data.key===job.plan.key&&data.plan?.width===job.plan.width&&data.plan?.height===job.plan.height&&data.plan?.ox===job.plan.ox&&data.plan?.oy===job.plan.oy&&data.pixels?.byteLength===surfaceMaterialBytes(job.plan)&&wanted.has(job.plan.key)&&bytes+data.pixels.byteLength<=capacity){
      ready.set(data.key,data);bytes+=data.pixels.byteLength;metrics.completed++;metrics.maxReadyBytes=Math.max(metrics.maxReadyBytes,bytes);metrics.workerMs.push(data.workerMs);if(metrics.workerMs.length>32)metrics.workerMs.shift();
     }else metrics.discarded++;
     pump();
    };
   }
   pending={...next,token:++sequence};worker.postMessage({token:pending.token,seed:terrain.seed,width:terrain.width,height:terrain.height,chunk:next.chunk});
  }catch{fail();}
 };
 return {
  update(chunks){
   if(disposed||disabled)return;
   wanted=new Map(chunks.map(chunk=>{const plan=surfaceMaterialPlan(terrain.seed,terrain.width,terrain.height,chunk);return [plan.key,{chunk,plan}];}));
   for(const k of [...ready.keys()])if(!wanted.has(k))drop(k);
   pump();
  },
  has(chunk){return ready.has(surfaceMaterialPlan(terrain.seed,terrain.width,terrain.height,chunk).key);},
  take(chunk){
   const key=surfaceMaterialPlan(terrain.seed,terrain.width,terrain.height,chunk).key,entry=ready.get(key);
   wanted.delete(key);if(entry){ready.delete(key);bytes-=entry.pixels.byteLength;metrics.used++;}pump();return entry??null;
  },
  discard(chunk){const key=surfaceMaterialPlan(terrain.seed,terrain.width,terrain.height,chunk).key;wanted.delete(key);drop(key);pump();},
  dispose(){disposed=true;worker?.terminate();worker=null;pending=null;ready.clear();wanted.clear();bytes=0;},
  get enabled(){return !disabled&&!disposed;},get pending(){return pending?.plan.key??null;},get readyCount(){return ready.size;},get readyBytes(){return bytes;},metrics,
 };
}
