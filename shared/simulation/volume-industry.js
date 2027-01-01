import {recordVolumeCatalogue} from './volume-catalogue.js';
import {recordVolumeEvidence,volumeAssemblerUnlocked} from './volume-programme.js';
import {volumeUnitCenter,volumeGridToRadial,gridFaceAt} from './volume-grid.js';
import {planetSurfaceRadius,volumeGeology,excavateVolume,canExcavateVolume,sampleVolumeDensity,vnorm,vscale,vlength,vadd,volumeTemperature,VOLUME_MAX_DIG_HEAT} from './planet-volume.js';
import {BUFFER_CAPACITY,totalCargo} from './inventory.js';

// A placed drill removes actual global rock under its cutting head. Neither a
// separate reserve counter nor a client-supplied material can create ore.
const drillSearchCache=new WeakMap();
const OFFSETS=Object.freeze([[0,0],[14,0],[-14,0],[0,14],[0,-14],[14,14],[-14,14],[14,-14],[-14,-14]]);
// The existing head first exhausts the original central bore. Once the first
// workshop has been researched, it can also work the finite rock beneath its
// own support footprint. The lateral cuts start deeper than the foundation,
// so they cannot make the platform sink. No extra resource is synthesized.
export function volumeDrillTarget(world,p,{expanded=false}={}){
 let cache=drillSearchCache.get(world);if(!cache){cache=new WeakMap();drillSearchCache.set(world,cache);}
 const prior=cache.get(p),key=[p.x,p.y,p.w,p.h,p.filter??'auto',expanded,world.editSequence].join(':');
 if(prior?.key===key)return prior.target;
 const center=volumeUnitCenter(world,p);if(!center)return null;
 const face=gridFaceAt(p.x,p.y)?.face,offsets=expanded?OFFSETS:OFFSETS.slice(0,1);
 let target=null;
 scan:for(const [dx,dy] of offsets){
  const radial=dx||dy?volumeGridToRadial(p.x+p.w/2+dx,p.y+p.h/2+dy,face):vnorm(center);if(!radial)continue;
  const surface=planetSurfaceRadius(world,radial);
  // Same shallow geological shelf, never a substitute for deep excavation.
  for(let depth=dx||dy?28:16;depth<=176;depth+=12){
   const point=vscale(radial,surface-depth);
   if(sampleVolumeDensity(world,point)<6||volumeTemperature(world,point)>VOLUME_MAX_DIG_HEAT)continue;
   const material=volumeGeology(world,point);
   if(p.filter&&p.filter!=='auto'&&p.filter!==material)continue;
   if(!canExcavateVolume(world,point,16))continue;
   target={point,depth,material};break scan;
  }
 }
 cache.set(p,{key,target});return target;
}
export function advanceVolumeDrill(p,dt,match){
 if(!p.powered||totalCargo(p)>0){return false;}
 const target=volumeDrillTarget(match.volumeWorld,p,{expanded:volumeAssemblerUnlocked(match.research?.volume)});p.process=target?.material??'';p.volumeDrillDepth=target?.depth??0;
 if(!target){p.elapsed=0;return false;}
 p.elapsed+=dt;if(p.elapsed<4000)return false;
 const result=excavateVolume(match.volumeWorld,target.point,16);
 p.elapsed-=4000;
 if(result.error)return false;
 let amount=0;
 for(const [key,n] of Object.entries(result.reward)){
  const accepted=Math.min(n,BUFFER_CAPACITY-amount);p[key]=(p[key]??0)+accepted;amount+=accepted;
 }
 // Radius 16 at a 16-unit lattice can expose at most eight cell centres.
 // The buffer starts empty, so no mined material is silently discarded.
 if(amount!==Object.values(result.reward).reduce((a,b)=>a+b,0))throw Error('Volume drill produced beyond physical buffer');
 if(!match.powerOverride){recordVolumeEvidence(match.research?.volume,'drilled',amount);recordVolumeCatalogue(match.research?.volume,match.volumeWorld,result.samples,'drilled');}
 for(const id of result.dirty)match.volumeUpdates.add(id);match.volumeRevision++;if(target.depth<54)match.volumeNatureDirty=true;
 return true;
}
