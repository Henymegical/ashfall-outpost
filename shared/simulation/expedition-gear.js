export const MAX_GEAR_LEVEL=3;
const level=v=>Math.max(0,Math.min(MAX_GEAR_LEVEL,Number.isInteger(v)?v:0));
export const createGear=(value={})=>({suit:level(value?.suit),cutter:level(value?.cutter)});
export const gearDamage=(gear,amount)=>Math.max(1,Math.ceil(amount*[1,.8,.65,.55][level(gear?.suit)]));
export const gearMiningTime=(gear,base=1100)=>Math.round(base*[1,.8,.65,.55][level(gear?.cutter)]);
