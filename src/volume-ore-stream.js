import {volumeDistanceMemo} from '../shared/simulation/volume-spatial-memo.js';
import {volumeOreGeometry} from './volume-ore-geometry.js';
const capacity=512,chunk=8,cacheLimit=1400;
export const volumeOreReserveBucket=n=>Math.max(1,Math.min(48,Math.ceil(n/8)*8));
export function attachVolumeOreStream(scene,state){
 const cache=new Map(),world=state.world;let worker=null,pending=null,token=0,workerEpoch=-1,frame=0,lastWorkerMs=0,disabled=false;
 const visible=()=>[...state.natureViews,...[...state.natureRetiring.values()].map(q=>q.prop)].filter(p=>p.kind==='deposit'&&p.view?.scene&&p.view.visible&&p.view.alpha>.002&&p.reserve>0);
 const key=p=>[p.x,p.y,p.w,p.h,p.material??'ore',volumeOreReserveBucket(p.reserve),p.volumeGroundRevision??0].join(':');
 // Keep the actual selectable view and authoritative ore cell. The old
 // baked isometric decal must not overlap the new physical geometry, even
 // when waiting for an asynchronously prepared outcrop.
 state.bindVolumeOre=p=>{
  if(p.kind!=='deposit'||p.view.volumeOreBound)return;
  p.view.volumeOreBound=true;p.view.renderWebGL=()=>{};p.view.renderCanvas=()=>{};
 };
 const start=(cells)=>{
  if(!cells.length||pending)return;
  if(!worker&&!disabled&&typeof Worker!=='undefined'){
   try{
    worker=new Worker(new URL('./volume-ore-worker.js',import.meta.url),{type:'module'});
    worker.onmessage=({data})=>{
     if(data.token!==pending?.token)return;
     pending=null;
     if(data.error){worker?.terminate();worker=null;workerEpoch=-1;disabled=true;return;}
     // A completed obsolete request still confirms the worker's terrain mirror.
     workerEpoch=data.epoch;if(data.revision!==(state.worldEditRevision??0))return;
     for(const r of data.results)if(r.geometry)cache.set(r.key,{geometry:r.geometry,ready:performance.now(),frame});
     lastWorkerMs=data.ms;
    };
    worker.onerror=()=>{worker?.terminate();worker=null;workerEpoch=-1;pending=null;disabled=true;};
   }catch{disabled=true;}
  }
  if(worker){const revision=state.worldEditRevision??0;pending={token:++token,revision};worker.postMessage({token,revision,seed:world.seed,cells,...state.renderer.terrainPacket(workerEpoch)});}
  else{const [r]=cells;const geometry=volumeOreGeometry(world,r.cell);if(geometry)cache.set(r.key,{geometry,ready:performance.now(),frame});}
 };
 state.collectVolumeOre=()=>{
  frame++;const now=performance.now();const out=[],missing=[],pos=state.actor.position;
  const props=visible().sort((a,b)=>volumeDistanceMemo(a.volumeLastPoint??pos,pos)-volumeDistanceMemo(b.volumeLastPoint??pos,pos)).slice(0,capacity),seen=new Set();
  for(const p of props){
   state.bindVolumeOre(p);const k=p.volumeRetireAnchor&&p.volumeOreKey?p.volumeOreKey:key(p);if(seen.has(k))continue;seen.add(k);
   let item=cache.get(k);const previous=p.volumeOreKey&&cache.get(p.volumeOreKey);
   if(!item){
    if(missing.length<chunk)missing.push({key:k,cell:{x:p.x,y:p.y,w:p.w,h:p.h,kind:p.kind,material:p.material,reserve:volumeOreReserveBucket(p.reserve)}});
    // A depletion bucket switch must not make the entire deposit flicker.
    // Ground edits, in contrast, must not leave the old mineral floating.
    if(previous&&p.volumeOreGroundRevision===(p.volumeGroundRevision??0))item=previous;else continue;
   }else{if(previous&&previous!==item)item.ready=Math.min(item.ready,now-280);p.volumeOreKey=k;p.volumeOreGroundRevision=p.volumeGroundRevision??0;}
   item.frame=frame;out.push({vertices:item.geometry.vertices,opacity:p.view.alpha*Math.min(1,Math.max(0,(now-item.ready)/280)),point:p.volumeLastPoint});
  }
  start(missing);
  if(cache.size>cacheLimit){const old=[...cache].filter(([k,r])=>!seen.has(k)&&r.frame!==frame).sort((a,b)=>a[1].frame-b[1].frame);for(const [k] of old){cache.delete(k);if(cache.size<=cacheLimit)break;}}
  state.oreMetrics={visible:props.length,rendered:out.length,cached:cache.size,pending:Boolean(pending),workerMs:lastWorkerMs,mirrorEpoch:workerEpoch};
  return out;
 };
 scene.events.once('shutdown',()=>{worker?.terminate();cache.clear();});
}
