import {caveExcavationMap} from './cave-excavation-visual.js';
import {cameraSettings,BASE_YAW} from './projection.js';

// One bounded full-material preparation. Ownership is global to the game
// module so a completed neighbouring region survives an actual scene handoff.
import {caveRegionKey,stashPreparedCaveRegion,preparedCaveRegionStatus} from './cave-region-cache.js';
let worker=null,pending=null,queued=null,serial=0;
function start(request){
 if(typeof Worker==='undefined')return false;
 try{
  if(!worker){
   worker=new Worker(new URL('./cave-region-worker.js',import.meta.url),{type:'module'});
   worker.onmessage=({data})=>{
    if(!pending||data.token!==pending.token)return;
    const finished=pending;pending=null;
    if(data.result&&!data.error&&data.key===finished.key)stashPreparedCaveRegion(data);
    const next=queued;queued=null;if(next&&next.key!==preparedCaveRegionStatus().key)start(next);
   };
   worker.onerror=()=>{worker?.terminate();worker=null;pending=null;queued=null;};
  }
  pending={...request,token:++serial};worker.postMessage(pending);return true;
 }catch{pending=null;return false;}
}
export function prepareCaveRegion(layout,yaw=cameraSettings.yaw){
 if(!layout||typeof Worker==='undefined')return false;
 // During orbit, wait for the real four-way settled orientation. A frame
 // painted at an intermediary yaw would be discarded on arrival.
 const q=((yaw-BASE_YAW)%90+90)%90;if(Math.min(q,90-q)>.01)return false;
 const map=layout.passage?layout.grid:caveExcavationMap(layout),key=caveRegionKey(layout,map,yaw);
 if(preparedCaveRegionStatus().key===key||pending?.key===key||queued?.key===key)return true;
 const request={key,seed:layout.seed,sector:layout.sector,passage:!!layout.passage,dug:[...(layout.dug??[])],yaw};
 if(pending){queued=request;return true;}
 return start(request);
}
export function caveRegionPreparationStatus(){const ready=preparedCaveRegionStatus();return {pending:pending?.key??null,ready:ready.key,bytes:ready.bytes};}
