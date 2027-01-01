import {technologyOpen} from './expedition.js';
import {researchReady} from './ground-research.js';
import {distanceToProp,CORE_HEALTH} from './world.js';
import {INTERACT_RANGE} from './actions.js';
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
export function repairStationTarget(station,units,base){
  const cx=station.x+station.w/2,cy=station.y+station.h/2;
  const nearby=units.filter(u=>Math.hypot(u.x+u.w/2-cx,u.y+u.h/2-cy)<=REPAIR_RANGE);
  const core=nearby.find(u=>u.kind==='relay'&&base?.coreHealth>0&&base.coreHealth<CORE_HEALTH);
  if(core)return core;
  return nearby.filter(u=>u.kind!=='relay'&&u.hp>0&&u.hp<u.maxHp).sort((a,b)=>a.hp/a.maxHp-b.hp/b.maxHp)[0]??null;
}
export function advanceRepairStation(station,units,dt,base){
  if(!station.powered||station.ore<1||!base)return false;
  const target=repairStationTarget(station,units,base);if(!target){station.elapsed=0;return false;}
  station.elapsed=Math.min(REPAIR_TIME,station.elapsed+dt);if(station.elapsed<REPAIR_TIME)return false;
  if(target.kind==='relay')base.coreHealth=Math.min(CORE_HEALTH,base.coreHealth+REPAIR_AMOUNT);
  else target.hp=Math.min(target.maxHp,target.hp+REPAIR_AMOUNT);
  station.ore--;station.elapsed=0;station.pulse=6;return true;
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
