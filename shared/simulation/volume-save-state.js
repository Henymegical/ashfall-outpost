// The local session always starts epoch 0 on reload. Preserve the sequence
// used for runtime unit IDs even if the latest building was demolished;
// older saves are migrated by scanning actual restored IDs.
const bounded=(n,max)=>Number.isSafeInteger(n)&&n>=0?Math.min(n,max):0;
export function restoredVolumeIdentity(raw={},unitsById){
 let nextId=bounded(raw.nextId,Number.MAX_SAFE_INTEGER-10000);
 for(const id of unitsById.keys()){const seq=/^unit:\d+:(\d+)$/.exec(id)?.[1];if(seq)nextId=Math.max(nextId,bounded(Number(seq),Number.MAX_SAFE_INTEGER-10000));}
 const savedHealth=Number.isFinite(raw.coreHealth)?Math.floor(raw.coreHealth):150,coreHealth=raw.phase==='lost'?0:Math.max(0,Math.min(150,savedHealth));
 return {nextId,coreHealth,wave:bounded(raw.wave,65535),phase:coreHealth===0||raw.phase==='lost'?'lost':raw.phase==='wave'?'wave':'prepare',hasCore:[...unitsById.values()].some(p=>p.kind==='relay'&&p.hp>0)};
}
