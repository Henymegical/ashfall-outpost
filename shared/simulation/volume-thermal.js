import {volumeFootprintCells,volumeGridNeighbor,volumeUnitCenter} from './volume-grid.js';
import {volumeTemperature} from './planet-volume.js';
import {smeltingJob} from './materials.js';

// First lumped thermal model: the casing/heat-exchanger temperature, not
// the furnace chamber or a claim of literal metallurgy. 16 kW rejected
// heat is in the nominal 30 kW electrical budget; open vents provide up
// to .28 kW/K effective heat rejection. Adjacent tall casings obstruct it.
export const FURNACE_HEAT_CAPACITY=8,FURNACE_REJECT_KW=16,FURNACE_PASSIVE_KW_K=.10,FURNACE_VENT_KW_K=.18;
export const FURNACE_DERATE_C=50,FURNACE_STOP_C=80;
const OCCLUSION=Object.freeze({belt:0,lamp:0.1,feeder:.45,crate:.55,battery:.8,drill:.9,turret:.45,machine:1,furnace:1,relay:1,freight:.55});
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const key=c=>`${c.x}:${c.y}`;
const cache=new WeakMap();
const same=(e,p)=>e.p===p&&e.x===p.x&&e.y===p.y&&e.w===p.w&&e.h===p.h&&e.kind===p.kind&&e.alive===(p.hp>0)&&e.volume===Boolean(p.volumeGrid);
function thermalOccupancy(units){const old=cache.get(units);if(old&&old.layout.length===units.length&&units.every((p,i)=>same(old.layout[i],p)))return old;
 const cells=new Map();for(const p of units)if(p.volumeGrid&&p.hp>0)for(const c of volumeFootprintCells(p))cells.set(key(c),p);
 const layout=units.map(p=>({p,x:p.x,y:p.y,w:p.w,h:p.h,kind:p.kind,alive:p.hp>0,volume:Boolean(p.volumeGrid)})),plan={layout,cells,clearances:new Map(),ambient:new WeakMap(),furnaces:units.filter(p=>p.volumeGrid&&p.kind==='furnace'&&p.hp>0)};cache.set(units,plan);return plan;
}
function clearance(cells,p){const own=new Set(volumeFootprintCells(p).map(key));let weight=0,edges=0;
 for(const c of volumeFootprintCells(p))for(let dir=0;dir<4;dir++){const n=volumeGridNeighbor(c,dir);if(!n||own.has(key(n)))continue;edges++;const q=cells.get(key(n));if(q&&q!==p)weight+=OCCLUSION[q.kind]??.75;}
 const open=edges?clamp(1-weight/edges,0,1):1,coefficient=FURNACE_PASSIVE_KW_K+FURNACE_VENT_KW_K*open;
 return {open,coefficient,relative:coefficient/(FURNACE_PASSIVE_KW_K+FURNACE_VENT_KW_K)};
}
export function volumeFurnaceClearance(units,p){const plan=thermalOccupancy(units);let r=plan.clearances.get(p);if(!r){r=clearance(plan.cells,p);if(units.includes(p))plan.clearances.set(p,r);}return r;}
export const volumeFurnaceTemperature=p=>Number.isFinite(p?.thermalD)?p.thermalD/10:-32;
const rateAt=t=>clamp((FURNACE_STOP_C-t)/(FURNACE_STOP_C-FURNACE_DERATE_C),0,1);
export const volumeFurnaceRate=p=>!p?.volumeGrid?1:rateAt(volumeFurnaceTemperature(p));
function ambientAt(world,p){const point=volumeUnitCenter(world,p);return point?volumeTemperature(world,point):-32;}
export function restoreVolumeThermal(world,p){if(!p.volumeGrid||p.kind!=='furnace')return;const ambient=ambientAt(world,p);p.thermalD=clamp(Number.isFinite(p.thermalD)?p.thermalD:ambient*10,ambient*10,1800);}
// Cooling continues with no job, no power or a removed base core. Exact
// exponential integration of C*dT/dt=Q-k*(T-Tambient), over a small tick.
export function advanceVolumeThermal(world,units,dt){if(!world||!Number.isFinite(dt)||dt<=0)return;const plan=thermalOccupancy(units);
 for(const p of plan.furnaces){let ambient=plan.ambient.get(p);if(ambient===undefined){ambient=ambientAt(world,p);plan.ambient.set(p,ambient);}let r=plan.clearances.get(p);if(!r){r=clearance(plan.cells,p);plan.clearances.set(p,r);}
  const prev=Number.isFinite(p.thermalD)?clamp(p.thermalD/10,ambient,180):ambient,rate=rateAt(prev),job=p.powered&&p.enabled?smeltingJob(p):null,heat=job?(job.rejectKW??FURNACE_REJECT_KW)*rate:0,eq=ambient+heat/r.coefficient;
  p.thermalD=clamp((eq+(prev-eq)*Math.exp(-r.coefficient*dt/1000/FURNACE_HEAT_CAPACITY))*10,ambient*10,1800);
 }
}
