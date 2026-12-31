import {recordVolumeCatalogue} from './volume-catalogue.js';
import {recordVolumeEvidence} from './volume-programme.js';
import {volumeUnitCenter} from './volume-grid.js';
import {planetSurfaceRadius,volumeGeology,excavateVolume,canExcavateVolume,sampleVolumeDensity,vnorm,vscale,vlength,vadd,volumeTemperature,VOLUME_MAX_DIG_HEAT} from './planet-volume.js';
import {BUFFER_CAPACITY,totalCargo} from './inventory.js';

// A placed drill removes actual global rock under its cutting head. Neither a
// separate reserve counter nor a client-supplied material can create ore.
export function volumeDrillTarget(world,p){
 const center=volumeUnitCenter(world,p);if(!center)return null;
 const radial=vnorm(center),surface=planetSurfaceRadius(world,radial);
 // The basic head can reach only the upper geological shelf. Deeper rock
 // requires underground machinery, keeping rare minerals an expedition goal.
 for(let depth=16;depth<=176;depth+=12){
  const point=vscale(radial,surface-depth);
  if(sampleVolumeDensity(world,point)<6||volumeTemperature(world,point)>VOLUME_MAX_DIG_HEAT)continue;
  const material=volumeGeology(world,point);
  if(p.filter&&p.filter!=='auto'&&p.filter!==material)continue;
  if(!canExcavateVolume(world,point,16))continue;
  return {point,depth,material};
 }
 return null;
}
export function advanceVolumeDrill(p,dt,match){
 if(!p.powered||totalCargo(p)>0){return false;}
 const target=volumeDrillTarget(match.volumeWorld,p);p.process=target?.material??'';p.volumeDrillDepth=target?.depth??0;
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
