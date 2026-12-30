import {distanceToProp} from './world.js';
import {INTERACT_RANGE} from './actions.js';
export const SYNTH_TIME=5000;
export const MED_READY=4500;
export const ROCKET_MODULES=3;
export const ROCKET_COST=Object.freeze({alloy:2,crystal:1,metal:2});
export const synthesisReady=p=>p.powered&&p.metal>=2&&p.crystal>=1&&p.alloy<8;
export function healAtStation(station,player){
 if(!station||station.kind!=='medbay')return {error:'no-target'};
 if(player.zone&&player.zone!=='surface'||distanceToProp(player,station)>INTERACT_RANGE)return {error:'out-of-range'};
 if(!station.powered)return {error:'no-power'};
 if(player.health>=100)return {error:'full'};
 if(!station.fiber||station.elapsed<MED_READY)return {error:'not-ready'};
 const moved=Math.min(40,100-player.health);station.fiber--;station.elapsed=0;player.health+=moved;station.pulse=6;return {error:null,moved};
}
export function assembleRocketModule(stage,expedition,bag){
 if(expedition?.stage!=='installed')return {error:'analyzer-required'};
 if(stage>=ROCKET_MODULES)return {error:'full'};
 if(Object.entries(ROCKET_COST).some(([k,n])=>(bag[k]??0)<n))return {error:'materials'};
 for(const [k,n] of Object.entries(ROCKET_COST))bag[k]-=n;
 return {error:null,moved:1};
}
