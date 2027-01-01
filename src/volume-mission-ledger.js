import {VOLUME_MISSION_STAGES} from '../shared/simulation/volume-mission-yard.js';
import {VOLUME_MISSION_YARD_RECIPE} from '../shared/simulation/inventory.js';

// A ledger of the game's abstract finished components, not a second recipe
// system. It intentionally counts only the player's bag, shared warehouses,
// and the yard buffer; work in progress/in transit is not double counted.
export function volumeMissionRemainingLedger({yard=null,units=[],bag={},stock={},finished=false}={}){
 if(finished)return [];
 const stage=Math.max(0,Math.min(VOLUME_MISSION_STAGES.length,Math.floor(yard?.missionStage??0))),required={};
 const add=parts=>{for(const [k,n] of Object.entries(parts))required[k]=(required[k]??0)+n;};
 if(!yard&&!(stock.missionyard>0))add(VOLUME_MISSION_YARD_RECIPE.ingredients);
 for(const entry of VOLUME_MISSION_STAGES.slice(stage))add(entry.input);
 const crates=units.filter(u=>u.kind==='crate'&&u.hp>0);
 const amount=x=>Math.max(0,Math.floor(Number(x)||0));
 return Object.entries(required).map(([key,needed])=>{const loaded=amount(yard?.[key]),carried=amount(bag[key]),stored=crates.reduce((n,u)=>n+amount(u[key]),0);return {key,needed,loaded,carried,stored,missing:Math.max(0,needed-loaded-carried-stored)};});
}
