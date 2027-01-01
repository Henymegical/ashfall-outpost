// Bounded fresh-product provenance. Preserve existing save field names;
// only a furnace or belt can retain a not-yet-delivered tag.
export const VOLUME_SMELTING_WITNESSES=Object.freeze({iron:['volumeIronWitness','ironProduced','ironDelivered'],water:['volumeWaterWitness','waterProduced','waterDelivered'],copper:['volumeCopperWitness','copperProduced','copperDelivered'],tin:['volumeTinWitness','tinProduced','tinDelivered'],silicon:['volumeSiliconWitness','siliconProduced','siliconDelivered']});
const amount=n=>Number.isSafeInteger(n)&&n>0?n:0;
export function normalizeVolumeSmeltingWitness(unit){const result={};for(const [key,[field]] of Object.entries(VOLUME_SMELTING_WITNESSES))result[field]=['furnace','belt'].includes(unit?.kind)?Math.min(amount(unit?.[field]),amount(unit?.[key])):0;return result;}
export function markVolumeSmeltingWitness(unit,key,n=1){const data=VOLUME_SMELTING_WITNESSES[key];if(!unit?.volumeGrid||!data||!amount(n)||!['furnace','belt'].includes(unit.kind))return;const field=data[0];unit[field]=Math.min(amount(unit[key]),amount(unit[field])+amount(n));}
export function takeVolumeSmeltingWitness(unit,key,n=1){const data=VOLUME_SMELTING_WITNESSES[key];if(!unit?.volumeGrid||!data)return 0;const field=data[0],before=Math.min(amount(unit[key]),amount(unit[field])),taken=Math.min(before,amount(n));unit[field]=before-taken;return taken;}
