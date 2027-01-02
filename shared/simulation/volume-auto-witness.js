// Provenance follows fungible physical material through automatic machinery.
// A manual withdrawal consumes the same bounded tags and cannot recreate them.
export const VOLUME_AUTO_WITNESS_KEYS=Object.freeze(['ore','stone','hematite','resonite','cuprite','crystal','cassiterite','sulfur','ice','iron']);
const amount=n=>Number.isSafeInteger(n)&&n>0?n:0;
// Optional display-only wire fields. These never enter the material ledger
// or authorize a transfer; older snapshots may simply omit them.
export const VOLUME_AUTO_WITNESS_FIELDS=Object.freeze({hematite:'witnessHematite',resonite:'witnessGraphite',iron:'witnessIron'});
export function volumeAutoWitnessAmount(unit,key){return unit?.volumeGrid&&VOLUME_AUTO_WITNESS_KEYS.includes(key)?Math.min(amount(unit[key]),amount(unit.volumeAutoWitness?.[key])):0;}
export function displayedVolumeWitness(unit,key){const name=VOLUME_AUTO_WITNESS_FIELDS[key],value=name?unit?.[name]:undefined;return Number.isSafeInteger(value)&&value>=0?Math.min(value,amount(unit?.[key])):null;}
export function normalizeVolumeAutoWitness(unit,raw=unit?.volumeAutoWitness){
 const result={};for(const key of VOLUME_AUTO_WITNESS_KEYS){const n=Math.min(amount(raw?.[key]),amount(unit?.[key]));if(n)result[key]=n;}return result;
}
export function takeVolumeAutoWitness(unit,key,n){
 if(!unit?.volumeGrid||!unit.volumeAutoWitness||!VOLUME_AUTO_WITNESS_KEYS.includes(key))return 0;
 const before=Math.min(amount(unit.volumeAutoWitness[key]),amount(unit[key])),taken=Math.min(before,amount(n));
 if(before-taken>0)unit.volumeAutoWitness[key]=before-taken;else delete unit.volumeAutoWitness[key];return taken;
}
export function addVolumeAutoWitness(unit,key,n){
 if(!unit?.volumeGrid||!VOLUME_AUTO_WITNESS_KEYS.includes(key)||!amount(n))return 0;
 unit.volumeAutoWitness??={};const value=Math.min(amount(unit[key]),amount(unit.volumeAutoWitness[key])+amount(n));if(value)unit.volumeAutoWitness[key]=value;return value;
}
