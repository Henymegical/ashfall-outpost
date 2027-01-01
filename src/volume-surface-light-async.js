import {createSurfaceLightField,surfaceLightSignature,SURFACE_LIGHT_SIZE} from './volume-surface-light-field.js';
// CPU rasterisation of the full multi-light field used to spike the main
// update when several hundred emitters were visible. Keep one worker job
// and at most one latest replacement; old camera frames never accumulate.
export function createAsyncSurfaceLightField(size=SURFACE_LIGHT_SIZE){
 let worker=null,failed=typeof Worker==='undefined',closed=false,pending=null,queued=null,current=null,currentKey='',desiredKey='',generation=0,token=0,revision=0,sync=null,workerMs=0,submitMs=0,dropped=0;
 function start(next){if(!next||closed||pending||failed)return;try{
  if(!worker){worker=new Worker(new URL('./volume-surface-light-worker.js',import.meta.url),{type:'module'});worker.onmessage=({data})=>{const old=pending;if(!old||old.token!==data.token)return;pending=null;if(data.error){failed=true;console.warn('Surface light worker fallback',data.error);worker.terminate();worker=null;return;}if(data.generation===generation&&(data.key===desiredKey||!current)){workerMs=data.ms??0;if(!data.unchanged){current={frame:data.frame,pixels:data.pixels,size:data.size,count:data.count,revision:++revision};currentKey=data.key;}}const q=queued;queued=null;if(q&&q.generation===generation&&q.key!==currentKey)start(q);};worker.onerror=()=>{failed=true;pending=null;worker?.terminate();worker=null;};}
  const started=performance.now();pending={...next,token:++token};worker.postMessage({...next,token,requestedSize:size,force:next.key!==currentKey});submitMs=performance.now()-started;
 }catch{failed=true;pending=null;worker?.terminate();worker=null;}}
 return {get current(){return current;},get metrics(){return {async:!failed,pending:!!pending,queued:!!queued,workerMs,submitMs,dropped,revision};},request(frame,lights){if(closed)return null;if(!lights.length){this.clear();return null;}const key=surfaceLightSignature(frame,lights);desiredKey=key;
  if(failed){if(current&&key===currentKey)return current;sync??=createSurfaceLightField(size);const result=sync.build(frame,lights);current={...result,revision:++revision};currentKey=key;return current;}
  if(key===currentKey){if(queued){queued=null;dropped++;}return current;}if(key===pending?.key&&pending.generation===generation){if(queued){queued=null;dropped++;}return current;}
  const next={frame,lights,key,generation};if(pending){if(queued&&queued.key!==key)dropped++;queued=next;}else start(next);return current;
 },clear(){if(!current&&!queued&&(!pending||pending.generation!==generation))return;generation++;current=null;currentKey='';desiredKey='';queued=null;},destroy(){closed=true;worker?.terminate();worker=null;pending=null;queued=null;current=null;}};
}
