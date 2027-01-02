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

// A read-only manufacturing estimate for these fictional game inventories.
// Direct mission stock is reserved before recursively expanding missing game
// materials, so a mechanism/steel already pledged to the yard cannot also
// be spent on a frame. Batch surplus can be reused by later demand.
import {assemblyRecipes,smeltingRecipes} from '../shared/simulation/materials.js';
const recipes=new Map([...smeltingRecipes(),...assemblyRecipes()].map(r=>[r.output,r]));
export function volumeMissionProductionPlan({yard=null,units=[],bag={},stock={},finished=false,ledger=null}={}){
 const rows=ledger??volumeMissionRemainingLedger({yard,units,bag,stock,finished});if(finished||!rows.length)return {manufacture:[],raw:[]};
 const available=new Map(),made=new Map(),raw=new Map(),amount=x=>Math.max(0,Math.floor(Number(x)||0));const add=(m,key,n)=>m.set(key,(m.get(key)??0)+n);
 for(const source of [bag,...units.filter(u=>u.kind==='crate'&&u.hp>0)])for(const [key,n] of Object.entries(source))if(typeof n==='number'&&n>0)add(available,key,amount(n));
 const take=(key,n)=>{const used=Math.min(n,available.get(key)??0);available.set(key,(available.get(key)??0)-used);return n-used;};
 for(const row of rows)take(row.key,Math.max(0,row.needed-row.loaded));
 function ensure(key,n){const need=take(key,n);if(!need)return;const recipe=recipes.get(key);if(!recipe){add(raw,key,need);return;}const yieldCount=recipe.qty??1,batches=Math.ceil(need/yieldCount),produced=batches*yieldCount;add(made,key,batches);add(available,key,produced-need);for(const [material,quantity] of Object.entries(recipe.input))ensure(material,quantity*batches);}
 for(const row of rows)ensure(row.key,row.missing);
 return {manufacture:[...made].map(([key,batches])=>({key,batches,quantity:batches*(recipes.get(key).qty??1)})),raw:[...raw].map(([key,quantity])=>({key,quantity}))};
}

import {volumeDistanceToFootprint} from '../shared/simulation/volume-grid.js';
// Only real living warehouses can become a field destination. The ledger
// still counts all shared stores; the shortcut selects the nearest one with
// the particular component rather than suggesting a remembered empty site.
export function volumeMissionStockLocations(rows,units,position=null,radius=3072){
 const crates=units.filter(u=>u.kind==='crate'&&u.hp>0&&typeof u.id==='string'&&u.id.length>0),out={};
 for(const row of rows){const options=crates.filter(u=>(u[row.key]??0)>0).map(u=>({id:u.id,x:u.x,y:u.y,quantity:Math.floor(u[row.key]),distance:position&&u.volumeGrid?volumeDistanceToFootprint(position,u,radius):Infinity}));options.sort((a,b)=>a.distance-b.distance||b.quantity-a.quantity||a.x-b.x||a.y-b.y);if(options.length)out[row.key]={...options[0],distance:Number.isFinite(options[0].distance)?Math.round(options[0].distance):null,stores:options.length};}
 return out;
}
