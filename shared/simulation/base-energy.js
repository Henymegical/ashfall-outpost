// Reserve energy and a crystal-fed pressure suppressor tie expedition loot to
// persistent protection. The battery uses the existing per-machine elapsed
// field (milliseconds, safely below the network's uint16 ceiling).
export const RESERVE_CAPACITY=45000;
export const DAMPENER_INTERVAL=18000;
export const DAMPENER_RANGE=192;
export const DAMPENER_FACTOR=.58;
const enabled=p=>p.enabled&&p.hp>0;
export const hasGenerator=units=>units.some(p=>p.kind==='machine'&&enabled(p));
export const hasPoweredCore=units=>units.some(p=>p.kind==='relay'&&enabled(p));
export const reserveUnits=units=>units.filter(p=>p.kind==='battery'&&enabled(p));
export const hasReserve=units=>reserveUnits(units).some(p=>(p.elapsed??0)>0);
export function reserveTime(units){return reserveUnits(units).reduce((n,p)=>n+Math.min(RESERVE_CAPACITY,Math.max(0,Number(p.elapsed)||0)),0);}
// Manual power override is a test control, not a way to generate charge. With
// a real generator every battery charges; without it, the reserve discharges
// in deterministic order, never powering a removed/disabled core.
export function advanceReserve(units,dt,override=false){
 if(override||dt<=0||!hasPoweredCore(units))return;
 const reserves=reserveUnits(units);if(hasGenerator(units)){
  for(const p of reserves)p.elapsed=Math.min(RESERVE_CAPACITY,(p.elapsed??0)+dt);
 }else{
  let demand=dt;
  for(const p of reserves){const used=Math.min(demand,p.elapsed??0);p.elapsed=Math.max(0,(p.elapsed??0)-used);demand-=used;if(demand<=0)break;}
 }
}
const distance=(p,e)=>Math.hypot(p.x+p.w/2-e.x,p.y+p.h/2-e.y);
export function advanceDampener(unit,enemies,dt){
 if(!unit.powered||!enemies?.some(e=>e.health>0&&distance(unit,e)<DAMPENER_RANGE))return false;
 if(unit.elapsed<=0){if(!unit.crystal)return false;unit.crystal--;unit.elapsed=DAMPENER_INTERVAL;unit.pulse=6;}
 unit.elapsed=Math.max(0,unit.elapsed-dt);return true;
}
// Overlapping emitters do not multiply their effect. A disabled or empty
// emitter cannot slow anyone, and the player's movement is unchanged.
export function dampenerFactor(enemy,units){
 return units.some(p=>p.kind==='dampener'&&p.powered&&p.elapsed>0&&p.hp>0&&distance(p,enemy)<DAMPENER_RANGE)?DAMPENER_FACTOR:1;
}
