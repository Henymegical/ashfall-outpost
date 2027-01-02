import {volumeGridToRadial} from './volume-grid.js';
import {VOLUME_RADIUS,vdot} from './planet-volume.js';

// Nominal power is reserved in kW; local storage is energy in kJ (1 kWh
// = 3600 kJ). The spherical battery uses elapsed as kJ, never legacy ms.
export const VOLUME_POWER_RADIUS=480,VOLUME_GENERATOR_CAPACITY=240,VOLUME_RESERVE_CAPACITY_KW=96;
export const VOLUME_BATTERY_ENERGY_KJ=14400,VOLUME_BATTERY_CHARGE_KW=60,VOLUME_BATTERY_EFFICIENCY=.90,VOLUME_POWER_STEP_MS=50;
const threshold=Math.cos(VOLUME_POWER_RADIUS/VOLUME_RADIUS);
const enabled=p=>Boolean(p.enabled&&p.hp>0);
const DECK=Object.freeze({relay:6,belt:1,crate:1,drill:18,furnace:30,freight:24,feeder:4,turret:6,lamp:0,machine:0,battery:0,cooler:8,assembler:14,medbay:3,repairbay:7,missionyard:36});
export const volumePowerDemand=p=>DECK[p?.kind]??2;
export const volumeBatteryEnergy=p=>Math.max(0,Math.min(VOLUME_BATTERY_ENERGY_KJ,Number.isFinite(p?.elapsed)?p.elapsed:0));
export const volumeBatteryChargeFraction=p=>volumeBatteryEnergy(p)/VOLUME_BATTERY_ENERGY_KJ;
const battery=p=>p.volumeGrid&&p.kind==='battery';
const seconds=dt=>Math.max(.001,dt/1000);
const dischargeCap=(p,dt)=>Math.min(VOLUME_RESERVE_CAPACITY_KW,Math.floor((volumeBatteryEnergy(p)+1e-8)/seconds(dt)));
const chargeCap=(p,dt)=>Math.min(VOLUME_BATTERY_CHARGE_KW,Math.max(0,(VOLUME_BATTERY_ENERGY_KJ-volumeBatteryEnergy(p))/(seconds(dt)*VOLUME_BATTERY_EFFICIENCY)));
const radialCache=new WeakMap();
const radial=p=>{
 if(!p||typeof p!=='object')return null;const key=[p.x,p.y,p.w,p.h].join(':'),old=radialCache.get(p);if(old?.key===key)return old.value;
 const value=volumeGridToRadial(p.x+(p.w??32)/2,p.y+(p.h??32)/2);radialCache.set(p,{key,value});return value;
};
export function volumePowerInRange(a,b){const ra=radial(a),rb=radial(b);return !!ra&&!!rb&&vdot(ra,rb)>=threshold-1e-10;}
// Same spherical centre-to-centre metric as the actual allocation radius.
export function volumePowerDistance(a,b){const ra=radial(a),rb=radial(b);return ra&&rb?Math.acos(Math.max(-1,Math.min(1,vdot(ra,rb))))*VOLUME_RADIUS:Infinity;}
const priority=p=>p.kind==='relay'?0:p.kind==='turret'?1:p.kind==='freight'?2:3;
const cmp=(a,b)=>a===b?0:a<b?-1:1;
const order=(a,b)=>a.x-b.x||a.y-b.y||cmp(String(a.kind),String(b.kind))||cmp(String(a.id??''),String(b.id??''));
const reachableSources=(at,sources)=>at?sources.map(s=>({source:s,dot:vdot(at,s.point)})).filter(s=>s.dot>=threshold-1e-10):[];
const spare=s=>s.capacity-s.used;
const sourceOrder=(a,b)=>Number(a.source.reserve)-Number(b.source.reserve)||spare(b.source)-spare(a.source)||b.dot-a.dot||order(a.source.unit,b.source.unit);
function computeVolumePowerPlan(units,override=false,dt=VOLUME_POWER_STEP_MS){
 const active=units.filter(enabled),core=active.some(p=>p.volumeGrid&&p.kind==='relay');
 const sources=active.filter(p=>p.volumeGrid&&(p.kind==='machine'||battery(p)&&dischargeCap(p,dt)>0)).sort(order).map(unit=>({unit,point:radial(unit),reserve:battery(unit),capacity:battery(unit)?dischargeCap(unit,dt):VOLUME_GENERATOR_CAPACITY,used:0,charging:0,consumers:0,unserved:0})).filter(s=>s.point);
 const generators=sources.filter(s=>!s.reserve),online=Boolean(override)||(core&&sources.length>0),assignments=new Map(),storage=new Map(),loads=[];
 for(const unit of units){const demand=volumePowerDemand(unit);if(!enabled(unit)){assignments.set(unit,{state:'off',demand,powered:false});continue;}
  if(override||unit.kind==='machine'||unit.kind==='lamp'){assignments.set(unit,{state:override?'override':'autonomous',demand:0,powered:true});continue;}
  // Storage is a source or a charger, never an ordinary consumer of itself.
  if(battery(unit))continue;
  if(!online){assignments.set(unit,{state:'no-grid',demand,powered:false});continue;}
  const reachable=reachableSources(radial(unit),sources);
  if(!reachable.length){assignments.set(unit,{state:'out-of-range',demand,powered:false});continue;}
  loads.push({unit,demand,reachable});
 }
 loads.sort((a,b)=>priority(a.unit)-priority(b.unit)||a.reachable.length-b.reachable.length||order(a.unit,b.unit));
 for(const {unit,demand,reachable} of loads){
  const feasible=reachable.filter(r=>spare(r.source)+1e-8>=demand).sort(sourceOrder);
  if(!feasible.length){for(const r of reachable)r.source.unserved++;assignments.set(unit,{state:'capacity',demand,powered:false});continue;}
  const source=feasible[0].source;source.used+=demand;source.consumers++;assignments.set(unit,{state:'powered',demand,powered:true,source:source.unit});
 }
 // Only unused generation in the battery's own field can charge it. Do not
 // charge and discharge at once, from another battery or in test override.
 for(const unit of units.filter(battery).sort(order)){
  let input=0,output=sources.find(s=>s.unit===unit)?.used??0,mode='off';
  const reachable=reachableSources(radial(unit),generators);
  if(enabled(unit)){
   if(override)mode='override';else if(!core)mode='isolated';else if(output>0)mode='discharging';else{
    const cap=chargeCap(unit,dt);let remaining=cap;
    for(const {source} of reachable.sort(sourceOrder)){const amount=Math.max(0,Math.min(remaining,spare(source)));if(amount<=0)continue;source.used+=amount;source.charging+=amount;input+=amount;remaining-=amount;if(remaining<=1e-8)break;}
    mode=input>1e-8?'charging':volumeBatteryEnergy(unit)>=VOLUME_BATTERY_ENERGY_KJ-.001?'full':volumeBatteryEnergy(unit)>0?'ready':'empty';
   }
  }
  const powered=enabled(unit)&&(override||core&&(output>0||input>0||volumeBatteryEnergy(unit)>0||reachable.length>0));
  storage.set(unit,{input,output,mode});assignments.set(unit,{state:mode,demand:input,powered});
 }
 return {online,sources,assignments,storage};
}
// Stable topology can share a plan for many ticks. At the end of charge or
// discharge the exact available rate becomes part of the key, preventing a
// cached allocation from spending energy that no longer exists.
const plans=new WeakMap();
const entry=(p,dt)=>({unit:p,kind:p.kind,x:p.x,y:p.y,w:p.w,h:p.h,id:p.id,volumeGrid:Boolean(p.volumeGrid),on:enabled(p),reserve:battery(p)?dischargeCap(p,dt):0,charge:battery(p)?chargeCap(p,dt):0});
const same=(e,p,dt)=>e.unit===p&&e.kind===p.kind&&e.x===p.x&&e.y===p.y&&e.w===p.w&&e.h===p.h&&e.id===p.id&&e.volumeGrid===Boolean(p.volumeGrid)&&e.on===enabled(p)&&e.reserve===(battery(p)?dischargeCap(p,dt):0)&&e.charge===(battery(p)?chargeCap(p,dt):0);
export function volumePowerPlan(units,override=false,dt=VOLUME_POWER_STEP_MS){const old=plans.get(units);if(old&&old.dt===dt&&old.override===Boolean(override)&&old.layout.length===units.length&&units.every((p,i)=>same(old.layout[i],p,dt)))return old.plan;const plan=computeVolumePowerPlan(units,override,dt);plans.set(units,{override:Boolean(override),dt,layout:units.map(p=>entry(p,dt)),plan});return plan;}
const applyPlan=(units,plan)=>{for(const unit of units){unit.powered=Boolean(plan.assignments.get(unit)?.powered);if(battery(unit)){const s=plan.storage.get(unit);unit.process=s?.mode+(s?.input>0?':'+s.input.toFixed(2):s?.output>0?':'+s.output.toFixed(2):'');unit.volumeBatteryFormat='kj1';}}return plan.online;};
export function supplyVolumePower(units,override=false){return applyPlan(units,volumePowerPlan(units,override));}
export function advanceVolumeEnergy(units,dt,override=false){
 if(!Number.isFinite(dt)||dt<=0)return supplyVolumePower(units,override);
 const plan=volumePowerPlan(units,override,dt);if(!override)for(const [unit,s] of plan.storage){unit.elapsed=Math.max(0,Math.min(VOLUME_BATTERY_ENERGY_KJ,volumeBatteryEnergy(unit)+(s.input*VOLUME_BATTERY_EFFICIENCY-s.output)*dt/1000));}
 // This allocation powered this tick; recompute at the next tick, not after
 // dissipating the last pulse and then mistakenly denying it to the load.
 return applyPlan(units,plan);
}
export function volumeBatteryMode(p){const [mode,rate]=String(p?.process??'').split(':');return {mode,rate:Math.max(0,Number(rate)||0)};}
export function volumePowerSummary(units){let capacity=0,used=0,powered=0,eligible=0,grid=0,reserve=0,energy=0,charge=0,discharge=0,storageCount=0;for(const p of units){if(battery(p)&&p.hp>0){storageCount++;energy+=volumeBatteryEnergy(p);}if(!enabled(p))continue;eligible++;if(p.powered)powered++;if(p.volumeGrid&&p.kind==='machine')grid+=VOLUME_GENERATOR_CAPACITY;else if(battery(p)){const s=volumeBatteryMode(p);reserve+=Math.max(dischargeCap(p,VOLUME_POWER_STEP_MS),s.mode==='discharging'?s.rate:0);if(s.mode==='charging')charge+=s.rate;if(s.mode==='discharging')discharge+=s.rate;}if(p.powered&&p.kind!=='machine'&&p.kind!=='lamp'&&!battery(p))used+=volumePowerDemand(p);}capacity=grid+reserve;return {capacity,used:used+charge,powered,eligible,grid,reserve,energy,charge,discharge,storageCount};}
