import {createGear} from './expedition-gear.js';
import {volumeProgrammeStages} from './volume-programme.js';
import {volumeDistanceToFootprint} from './volume-grid.js';
import {INTERACT_RANGE} from './actions.js';

// Only first-generation field equipment is designed for the spherical
// prototype. These modules use currently obtainable materials, require
// real trials and a powered existing relay. No old workbench or advanced
// fabrication station is silently unlocked.
export const VOLUME_FIELD_GEAR=Object.freeze({
 cutter:Object.freeze({name:'Керамическая режущая насадка',effect:'Цикл ручной добычи −20%',stage:0,cost:Object.freeze({metal:3,crystal:2,iron:1})}),
 suit:Object.freeze({name:'Сегментированный защитный слой',effect:'Входящий урон −20%',stage:2,cost:Object.freeze({metal:4,fiber:4,membrane:2})}),
});
export function volumeFieldGearState(kind,gear,programme,units,bag,{powerOverride=false,station=null}={}){
 const recipe=VOLUME_FIELD_GEAR[kind];if(!recipe)return null;
 const level=createGear(gear)[kind],stage=volumeProgrammeStages(programme,units,{powerOverride})[recipe.stage],power=Boolean(station?.kind==='relay'&&station.hp>0&&station.enabled!==false&&station.powered&&!powerOverride);
 const missing=Object.entries(recipe.cost).filter(([k,n])=>(bag?.[k]??0)<n).map(([k,n])=>({key:k,have:bag?.[k]??0,need:n}));
 return {recipe,level,complete:level>=1,stage:stage.name,verified:stage.done,power,missing,ready:level<1&&stage.done&&power&&!missing.length};
}
export function upgradeVolumeFieldGear(match,player,station,kind){
 if(!match.volumeWorld||station?.kind!=='relay'||!station.volumeGrid||!match.units.includes(station)||!player?.volumeActor)return {error:'no-target'};
 if(player.zone!=='surface'||volumeDistanceToFootprint(player.volumeActor.position,station,match.volumeWorld.radius)>INTERACT_RANGE)return {error:'out-of-range'};
 const state=volumeFieldGearState(kind,player.gear,match.research?.volume,match.units,player.bag,{powerOverride:match.powerOverride,station});
 if(!state)return {error:'unavailable'};if(state.complete)return {error:'gear-complete'};if(!state.power)return {error:'no-power'};if(!state.verified)return {error:'research-incomplete'};if(state.missing.length)return {error:'materials'};
 // Authoritative personal recipe, one install and one atomic debit.
 for(const [k,n] of Object.entries(state.recipe.cost))player.bag[k]-=n;
 player.gear={...createGear(player.gear),[kind]:1};station.pulse=6;return {error:null,moved:1};
}
