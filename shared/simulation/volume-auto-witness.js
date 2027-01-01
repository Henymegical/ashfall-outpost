// Provenance follows fungible physical material through automatic machinery.
// A manual withdrawal consumes the same bounded tags and cannot recreate them.
export const VOLUME_AUTO_WITNESS_KEYS=Object.freeze(['ore','stone','hematite','resonite','cuprite','crystal','cassiterite','sulfur','ice','iron']);
const amount=n=>Number.isSafeInteger(n)&&n>0?n:0;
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
