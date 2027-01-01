import {VOLUME_MISSION_INPUTS} from './volume-mission-yard.js';
import {takeVolumeSmeltingWitness} from './volume-smelting-witness.js';
import {takeVolumeAssemblyWitness} from './volume-assembly-witness.js';
import {VOLUME_COOLANT_CAPACITY} from './volume-thermal.js';
import {takeVolumeAutoWitness} from './volume-auto-witness.js';
export const freightResources=Object.freeze(['ore','stone','crystal','fiber','resonite','membrane','hematite','cuprite','cassiterite','sulfur']);
// Shared production and inventory rules. The UI never mutates counts directly.
import {materialNames,smeltingInputs,smeltingOutputs,smeltingMaterials,VOLUME_SMELTING_MATERIALS,VOLUME_SMELTING_INPUTS,VOLUME_FURNACE_BYPASS,volumeFurnaceAccepts,VOLUME_DRILL_MATERIALS,assemblyMaterialsFor,assemblyAccepts} from './materials.js';
export const resources=materialNames;
export const resourceKeys=Object.keys(resources);
export const STORAGE_CAPACITY=120;
export const FIELD_MEDGEL_LIMIT=3;
export const BUFFER_CAPACITY=8;
export const machineKinds=['drill','furnace','crate','medbay','repairbay','feeder','assembler','freight','missionyard'];
export const conveyorResources=resourceKeys.filter(k=>k!=='medgel');

export const recipes={
  belt:{ingredients:{metal:1},yield:2},
  drill:{ingredients:{metal:4,stone:2},yield:1},
  furnace:{ingredients:{stone:5,ore:2},yield:1},
  crate:{ingredients:{metal:2,fiber:2},yield:1},
  machine:{ingredients:{metal:6,crystal:1},yield:1},
  turret:{ingredients:{metal:5,crystal:1},yield:1},
  lamp:{ingredients:{metal:2,crystal:1},yield:1},
  feeder:{ingredients:{metal:2,stone:1,crystal:1},yield:1},
};
// Planetary equipment uses the actual staged industrial materials.
export const VOLUME_BATTERY_RECIPE=Object.freeze({ingredients:Object.freeze({iron:4,copper:2,cell:2}),yield:1});
export const VOLUME_COOLER_RECIPE=Object.freeze({ingredients:Object.freeze({iron:3,copper:3,metal:2}),yield:1});
export const VOLUME_ASSEMBLER_RECIPE=Object.freeze({ingredients:Object.freeze({iron:2,copper:2,metal:2,stone:3}),yield:1});
export const VOLUME_REPAIRBAY_RECIPE=Object.freeze({ingredients:Object.freeze({iron:1,metal:2,stone:4}),yield:1});
export const VOLUME_MEDBAY_RECIPE=Object.freeze({ingredients:Object.freeze({iron:1,metal:2,fiber:2}),yield:1});
export const VOLUME_MISSION_YARD_RECIPE=Object.freeze({ingredients:Object.freeze({structuralFrame:2,steel:2,mechanism:1,metal:4}),yield:1});
export const recipeFor=kind=>({missionyard:VOLUME_MISSION_YARD_RECIPE,repairbay:VOLUME_REPAIRBAY_RECIPE,medbay:VOLUME_MEDBAY_RECIPE,assembler:VOLUME_ASSEMBLER_RECIPE,cooler:VOLUME_COOLER_RECIPE,battery:VOLUME_BATTERY_RECIPE}[kind]??recipes[kind]);
export function craftLimit(kind,bag,volume=false){
  const recipe=recipeFor(kind,volume);
  if(!recipe)return 0;
  return Math.max(0,Math.min(kind==='missionyard'?1:Infinity,...Object.entries(recipe.ingredients).map(([key,n])=>Math.floor((bag[key]??0)/n))));
}
export function craft(kind,quantity,bag,stock,volume=false){
  const recipe=recipeFor(kind,volume);
  if(!recipe||!Number.isSafeInteger(quantity)||quantity<1||quantity>craftLimit(kind,bag,volume))return 0;
  for(const [key,n] of Object.entries(recipe.ingredients))bag[key]-=n*quantity;
  const count=recipe.yield*quantity;
  stock[kind]=(stock[kind]??0)+count;
  return count;
}

export function totalCargo(p){
  return resourceKeys.reduce((n,key)=>n+(p[key]??0),0);
}
export function machineResources(p){
  return p.kind==='missionyard'?VOLUME_MISSION_INPUTS:p.kind==='cooler'?['water']:p.kind==='crate'?resourceKeys:['belt','feeder'].includes(p.kind)?conveyorResources:p.kind==='furnace'?[...VOLUME_SMELTING_MATERIALS,...VOLUME_FURNACE_BYPASS]:p.kind==='assembler'?assemblyMaterialsFor(p):p.kind==='freight'?[...freightResources,'ice']:p.kind==='drill'?VOLUME_DRILL_MATERIALS:p.kind==='medbay'?['fiber']:p.kind==='repairbay'?['ore','stone']:[];
}
export function capacity(p,key){
  if(p.kind==='missionyard'&&VOLUME_MISSION_INPUTS.includes(key))return 32;
  if(p.kind==='cooler'&&key==='water')return VOLUME_COOLANT_CAPACITY;
  if(p.kind==='crate'&&resourceKeys.includes(key))return STORAGE_CAPACITY;
  if(['belt','feeder'].includes(p.kind)&&conveyorResources.includes(key))return 1;
  return machineResources(p).includes(key)?BUFFER_CAPACITY:0;
}
export function freeCapacity(p,key){
  return Math.max(0,capacity(p,key)-(p.kind==='crate'||p.kind==='drill'||['belt','feeder'].includes(p.kind)?totalCargo(p):p[key]??0));
}
export function acceptsDeposit(p,key){
  return (p.kind==='missionyard'&&VOLUME_MISSION_INPUTS.includes(key))||(p.kind==='cooler'&&key==='water')||(p.kind==='crate'&&resourceKeys.includes(key))||(p.kind==='furnace'&&(volumeFurnaceAccepts(p,key)||VOLUME_FURNACE_BYPASS.includes(key)))||(p.kind==='assembler'&&assemblyAccepts(p,key))||(p.kind==='medbay'&&key==='fiber')||(p.kind==='repairbay'&&['ore','stone'].includes(key));
}
const quantity=n=>n===Infinity?Infinity:Number.isSafeInteger(n)&&n>0?n:0;
export function depositResource(p,bag,key,n=Infinity){
  if(!acceptsDeposit(p,key))return 0;
  const moved=Math.min(quantity(n),bag[key]??0,freeCapacity(p,key));
  if(moved>0){bag[key]-=moved;p[key]=(p[key]??0)+moved;p.pulse=6;}
  return moved;
}
export function withdrawResource(p,bag,key,n=Infinity){
  if(!resourceKeys.includes(key))return 0;
  const moved=Math.min(quantity(n),p[key]??0,key==='medgel'?Math.max(0,FIELD_MEDGEL_LIMIT-(bag.medgel??0)):Infinity);
  if(moved>0){
    takeVolumeAutoWitness(p,key,moved);takeVolumeAssemblyWitness(p,key,moved);takeVolumeSmeltingWitness(p,key,moved);p[key]-=moved;bag[key]=(bag[key]??0)+moved;
    if(['belt','feeder'].includes(p.kind)||(p.kind==='furnace'&&(p.volumeGrid?VOLUME_SMELTING_INPUTS:smeltingInputs).includes(key))||(p.kind==='assembler'&&assemblyAccepts(p,key))||(p.kind==='medbay'&&!p.fiber))p.elapsed=0;
  }
  return moved;
}
export function withdrawAll(p,bag){
  return resourceKeys.reduce((n,key)=>n+withdrawResource(p,bag,key),0);
}

// Dismantling returns cargo to the backpack. Never silently discard medicine
// which cannot fit: reject before moving any other material or building stock.
export function recoverCargoForDismantle(p,bag){
  if((p.medgel??0)>Math.max(0,FIELD_MEDGEL_LIMIT-(bag.medgel??0)))return false;
  withdrawAll(p,bag);return true;
}
