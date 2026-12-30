import {technologyOpen} from './expedition.js';
import {distanceToProp} from './world.js';
import {INTERACT_RANGE} from './actions.js';
export const GEAR_UPGRADES=Object.freeze({
 suit:Object.freeze([
  Object.freeze({name:'Композитная бронепластина',effect:'−20% входящего урона',cost:Object.freeze({alloy:2,fiber:4,crystal:2})}),
  Object.freeze({name:'Резонансный экзослой',effect:'−35% входящего урона',cost:Object.freeze({matrix:2,alloy:3,fiber:6,crystal:4,metal:3})}),
  Object.freeze({name:'Адаптивная защита',effect:'−45% входящего урона',cost:Object.freeze({matrix:4,mechanism:2,circuit:2,cell:1})}),
 ]),
 cutter:Object.freeze([
  Object.freeze({name:'Фокусирующая насадка',effect:'Цикл ручной добычи −20%',cost:Object.freeze({alloy:2,crystal:3,metal:3})}),
  Object.freeze({name:'Импульсный резак',effect:'Цикл добычи −35%, +1 кварц на глубокую жилу',cost:Object.freeze({matrix:3,alloy:2,resonite:3,metal:5})}),
  Object.freeze({name:'Минералогическая насадка',effect:'Цикл добычи −45%, +1 кварц в глубине и +1 единица полезной руды из жилы',cost:Object.freeze({mechanism:3,circuit:2,cell:2,matrix:3})}),
 ]),
});
export const MAX_GEAR_LEVEL=3;
const level=v=>Math.max(0,Math.min(MAX_GEAR_LEVEL,Number.isInteger(v)?v:0));
export const createGear=(value={})=>({suit:level(value?.suit),cutter:level(value?.cutter)});
export const gearRecipe=(kind,gear)=>GEAR_UPGRADES[kind]?.[level(gear?.[kind])]??null;
export const gearDamage=(gear,amount)=>Math.max(1,Math.ceil(amount*[1,.8,.65,.55][level(gear?.suit)]));
export const gearMiningTime=(gear,base=1100)=>Math.round(base*[1,.8,.65,.55][level(gear?.cutter)]);
export const gearCrystalYield=(gear,sector,base)=>base+(level(gear?.cutter)>=2&&sector>1?1:0);
export const gearOreBonus=gear=>level(gear?.cutter)===3?1:0;
export function gearSummary(gear){return (gear?.suit||gear?.cutter)?` · Костюм ${gear?.suit??0}/${MAX_GEAR_LEVEL} · Резак ${gear?.cutter??0}/${MAX_GEAR_LEVEL}`:'';}

// A real personal modification crafted at a powered station. No client
// chooses reduction, output or cost. Both solo and server spend the recipe
// atomically, and another player's state cannot be affected.
export function upgradeGear(station,player,kind,expedition){
 if(station?.kind!=='workbench')return {error:'no-target'};
 if(player.zone&&player.zone!=='surface'||distanceToProp(player,station)>INTERACT_RANGE)return {error:'out-of-range'};
 if(!station.powered)return {error:'no-power'};
 if(!technologyOpen(expedition))return {error:'analyzer-required'};
 if(!Object.hasOwn(GEAR_UPGRADES,kind)||!player.bag)return {error:'unavailable'};
 const gear=createGear(player.gear),recipe=gearRecipe(kind,gear);if(!recipe)return {error:'gear-complete'};
 if(Object.entries(recipe.cost).some(([k,n])=>(player.bag[k]??0)<n))return {error:'materials'};
 for(const [k,n] of Object.entries(recipe.cost))player.bag[k]-=n;
 gear[kind]++;player.gear=gear;station.pulse=6;return {error:null,moved:gear[kind]};
}
