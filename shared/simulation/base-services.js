import {technologyOpen} from './expedition.js';
import {researchReady} from './ground-research.js';
import {distanceToProp,CORE_HEALTH} from './world.js';
import {INTERACT_RANGE} from './actions.js';
import {volumeGridToRadial,volumeDistanceToFootprint} from './volume-grid.js';
import {planetDistance} from './planet-sphere.js';
import {VOLUME_RADIUS} from './planet-volume.js';
import {FIELD_MEDGEL_LIMIT} from './inventory.js';
export {FIELD_MEDGEL_LIMIT};
export const SYNTH_TIME=5000;
export const MED_READY=4500;
export const REPAIR_TIME=5000;
export const REPAIR_RANGE=224;
export const REPAIR_AMOUNT=15;
export const ROCKET_STAGES=Object.freeze([
 Object.freeze({name:'Материальная лаборатория',cost:Object.freeze({alloy:2,crystal:1,metal:2})}),
 Object.freeze({name:'Резервный контур',cost:Object.freeze({alloy:1,crystal:2,metal:3})}),
 Object.freeze({name:'Металлургическая линия',cost:Object.freeze({alloy:3,crystal:2,metal:1})}),
 Object.freeze({name:'Механическая линия',cost:Object.freeze({mechanism:2,wire:4,iron:3})}),
 Object.freeze({name:'Глубинный узел',cost:Object.freeze({cell:2,contact:4,copper:2})}),
 Object.freeze({name:'Лаборатория автоматики',cost:Object.freeze({circuit:2,mechanism:2,silicon:2})}),
 Object.freeze({name:'Композитная лаборатория',cost:Object.freeze({matrix:4,wire:3,mechanism:2})}),
 Object.freeze({name:'Магистраль недр',cost:Object.freeze({circuit:4,cell:4,matrix:3})}),
 Object.freeze({name:'Квалификационный комплекс',cost:Object.freeze({mechanism:4,circuit:4,contact:6,cell:4,matrix:5})}),

]);
export const ROCKET_MODULES=ROCKET_STAGES.length;
export const rocketModuleRecipe=stage=>ROCKET_STAGES[stage]??null;
export const synthesisReady=p=>p.powered&&p.metal>=2&&p.crystal>=1&&p.alloy<8;
export function healAtStation(station,player,distance=null){
 if(!station||station.kind!=='medbay')return {error:'no-target'};
 if(player.zone&&player.zone!=='surface'||(distance??distanceToProp(player,station))>INTERACT_RANGE)return {error:'out-of-range'};
 if(!station.powered)return {error:'no-power'};
 if(player.health>=100)return {error:'full'};
 if(!station.fiber||station.elapsed<MED_READY)return {error:'not-ready'};
 const moved=Math.min(40,100-player.health);station.fiber--;station.elapsed=0;player.health+=moved;station.pulse=6;return {error:null,moved};
}
export function assembleRocketModule(stage,expedition,bag,qualification=null){
 if(!technologyOpen(expedition))return {error:'analyzer-required'};
 if(stage>=ROCKET_MODULES)return {error:'full'};
 const recipe=rocketModuleRecipe(stage);if(!recipe)return {error:'unavailable'};
 if(qualification&&!researchReady(stage,qualification.research,qualification.units))return {error:'research-incomplete'};
 if(Object.entries(recipe.cost).some(([k,n])=>(bag[k]??0)<n))return {error:'materials'};
 for(const [k,n] of Object.entries(recipe.cost))bag[k]-=n;
 return {error:null,moved:1};
}

// The field maintenance station spends real conveyor-fed ore; it does not
// resurrect destroyed structures or grant passive infinite healing.
const repairDistance=(a,b)=>{if(a.volumeGrid&&b.volumeGrid){const ar=volumeGridToRadial(a.x+a.w/2,a.y+a.h/2),br=volumeGridToRadial(b.x+b.w/2,b.y+b.h/2);return ar&&br?planetDistance(ar,br,VOLUME_RADIUS):Infinity;}if(a.volumeGrid!==b.volumeGrid&&(a.volumeGrid||b.volumeGrid))return Infinity;return Math.hypot(a.x+a.w/2-b.x-b.w/2,a.y+a.h/2-b.y-b.h/2);};
const repairable=(u,base)=>u.hp>0&&(u.kind==='relay'?base?.coreHealth>0&&base.coreHealth<CORE_HEALTH:u.hp<u.maxHp);
export function repairStationTarget(station,units,base){
  const nearby=units.filter(u=>repairDistance(station,u)<=REPAIR_RANGE&&repairable(u,base));
  return nearby.find(u=>u.kind==='relay')??nearby.sort((a,b)=>a.hp/a.maxHp-b.hp/b.maxHp||repairDistance(station,a)-repairDistance(station,b))[0]??null;
}
// Raw mineral aggregate is the game's consumable patching stock. It repairs
// integrity points only; no real material/engineering recipe is simulated.
export const repairStationSupply=p=>p?.ore>=1?{key:'ore',amount:1}:p?.volumeGrid&&p.stone>=3?{key:'stone',amount:3}:null;
export function advanceRepairStation(station,units,dt,base){
  if(!station.powered||station.hp<=0||!base||station.volumeGrid&&base.powerOverride)return false;
  const supply=repairStationSupply(station),target=repairStationTarget(station,units,base);if(!target){station.elapsed=0;return false;}if(!supply)return false;
  station.elapsed=Math.min(REPAIR_TIME,station.elapsed+dt);if(station.elapsed<REPAIR_TIME)return false;
  if(target.kind==='relay')base.coreHealth=Math.min(CORE_HEALTH,base.coreHealth+REPAIR_AMOUNT);
  else target.hp=Math.min(target.maxHp,target.hp+REPAIR_AMOUNT);
  station[supply.key]-=supply.amount;station.elapsed=0;station.pulse=6;return true;
}
// Manual spherical repair chooses a genuinely damaged object within physical
// footprint reach, even across a chart seam; old flat repair stays unchanged.
export function repairVolumeNearest(match,player){
 const actor=player?.volumeActor;if(!actor||player.zone!=='surface'||match.coreHealth<=0)return 'no-target';
 const near=match.units.filter(p=>p.volumeGrid&&p.hp>0&&volumeDistanceToFootprint(actor.position,p,match.volumeWorld.radius)<=INTERACT_RANGE);
 const target=near.filter(p=>repairable(p,match)).sort((a,b)=>volumeDistanceToFootprint(actor.position,a,match.volumeWorld.radius)-volumeDistanceToFootprint(actor.position,b,match.volumeWorld.radius))[0];
 if(!target)return near.length?'full':'no-target';const bag=player.bag,supply=bag.ore>=2?{key:'ore',amount:2}:bag.stone>=6?{key:'stone',amount:6}:null;if(!supply)return 'no-ore';bag[supply.key]-=supply.amount;
 if(target.kind==='relay')match.coreHealth=Math.min(CORE_HEALTH,match.coreHealth+35);else target.hp=Math.min(target.maxHp,target.hp+35);target.pulse=6;return 'repaired';
}

export const FIELD_MEDGEL_HEAL=25;
export const FIELD_MEDGEL_COOLDOWN=2500;
// The same charge can heal at the base (+40) or be packed for a later trip
// (+25). A kit is a real personal resource, not a free cave heal.
export function packMedgel(station,player,distance=null){
 if(!station||station.kind!=='medbay')return {error:'no-target'};
 if(player.zone&&player.zone!=='surface'||(distance??distanceToProp(player,station))>INTERACT_RANGE)return {error:'out-of-range'};
 if(!station.powered)return {error:'no-power'};
 if(!player.bag)return {error:'unavailable'};
 if((player.bag.medgel??0)>=FIELD_MEDGEL_LIMIT)return {error:'medgel-full'};
 if(!station.fiber||station.elapsed<MED_READY)return {error:'not-ready'};
 station.fiber--;station.elapsed=0;station.pulse=6;player.bag.medgel=(player.bag.medgel??0)+1;return {error:null,moved:1};
}
export function useMedgel(player,time){
 if(player.zone&&!['surface','cave','volume'].includes(player.zone))return {error:'wrong-zone'};
 if(!player.bag?.medgel)return {error:'no-medgel'};
 if(player.health>=100)return {error:'full'};
 if(time<(player.medgelUntil??0))return {error:'medgel-cooldown'};
 const moved=Math.min(FIELD_MEDGEL_HEAL,100-player.health);
 player.bag.medgel--;player.health+=moved;player.medgelUntil=time+FIELD_MEDGEL_COOLDOWN;return {error:null,moved};
}
