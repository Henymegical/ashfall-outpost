import {volumeFootprintCells,volumeGridNeighbor,volumeUnitCenter} from './volume-grid.js';
import {volumeTemperature} from './planet-volume.js';
import {smeltingJob} from './materials.js';
import {recordVolumeEvidence} from './volume-programme.js';

// First lumped thermal model: the casing/heat-exchanger temperature, not
// the furnace chamber or a claim of literal metallurgy. 16 kW rejected
// heat is in the nominal 30 kW electrical budget; open vents provide up
// to .28 kW/K effective heat rejection. Adjacent tall casings obstruct it.
export const FURNACE_HEAT_CAPACITY=8,FURNACE_REJECT_KW=16,FURNACE_PASSIVE_KW_K=.10,FURNACE_VENT_KW_K=.18;
export const FURNACE_DERATE_C=50,FURNACE_STOP_C=80;
export const VOLUME_COOLANT_CAPACITY=4,VOLUME_COOLER_RADIATOR_KW_K=.34,VOLUME_COOLER_MIN_OPEN=.15,VOLUME_COOLER_PUMP_HEAT_KW=.7;
// Normalized batch enthalpy: sensible heat of water and ice plus a latent
// plateau at 0 C. The ratio (40/.5 = 80 K) approximates water's fusion heat
// relative to its liquid heat capacity, not literal mass of game inventory.
const COOLANT_LIQUID_C=.5,COOLANT_ICE_C=.25,COOLANT_LATENT=40,COOLANT_MIN_C=5,COOLANT_HEATER_KW=6,COOLANT_INSULATION_KW_K=.025,COOLANT_COUPLING_KW_K=.55;
const fluidEnergy=t=>t<0?t*COOLANT_ICE_C-COOLANT_LATENT:t*COOLANT_LIQUID_C;
const fluidTemp=e=>e< -COOLANT_LATENT?(e+COOLANT_LATENT)/COOLANT_ICE_C:e<0?0:e/COOLANT_LIQUID_C;
const fluidMin=fluidEnergy(COOLANT_MIN_C);
export const volumeCoolantTemperature=p=>Number.isFinite(p?.thermalD)?p.thermalD/10:-32;
const OCCLUSION=Object.freeze({belt:0,lamp:0.1,feeder:.45,crate:.55,battery:.8,cooler:.55,drill:.9,turret:.45,machine:1,furnace:1,relay:1,freight:.55});
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const key=c=>`${c.x}:${c.y}`;
const cache=new WeakMap();
const same=(e,p)=>e.p===p&&e.x===p.x&&e.y===p.y&&e.w===p.w&&e.h===p.h&&e.kind===p.kind&&e.alive===(p.hp>0)&&e.volume===Boolean(p.volumeGrid);
function thermalOccupancy(units){const old=cache.get(units);if(old&&old.layout.length===units.length&&units.every((p,i)=>same(old.layout[i],p)))return old;
 const cells=new Map();for(const p of units)if(p.volumeGrid&&p.hp>0)for(const c of volumeFootprintCells(p))cells.set(key(c),p);
 const layout=units.map(p=>({p,x:p.x,y:p.y,w:p.w,h:p.h,kind:p.kind,alive:p.hp>0,volume:Boolean(p.volumeGrid)})),plan={layout,cells,clearances:new Map(),ambient:new WeakMap(),furnaces:units.filter(p=>p.volumeGrid&&p.kind==='furnace'&&p.hp>0),coolers:units.filter(p=>p.volumeGrid&&p.kind==='cooler'&&p.hp>0),pairs:new Map(),contacts:new Map()};
 // Pair one radiator with one furnace by actual shared footprint edges. A
 // stable maximum-contact-first pairing prevents stacking or cross-seam ghosts.
 const links=[];for(const c of plan.coolers){const contact=new Map();for(const cell of volumeFootprintCells(c))for(let dir=0;dir<4;dir++){const n=volumeGridNeighbor(cell,dir),f=n&&cells.get(key(n));if(f?.kind==='furnace')contact.set(f,(contact.get(f)??0)+1);}plan.contacts.set(c,contact);for(const [f,edges] of contact)links.push({c,f,edges});}
 links.sort((a,b)=>b.edges-a.edges||a.c.x-b.c.x||a.c.y-b.c.y||a.f.x-b.f.x||a.f.y-b.f.y);for(const {c,f} of links)if(!plan.pairs.has(c)&&!plan.pairs.has(f)){plan.pairs.set(c,f);plan.pairs.set(f,c);}
 cache.set(units,plan);return plan;
}
function clearance(cells,p){const own=new Set(volumeFootprintCells(p).map(key));let weight=0,edges=0;
 for(const c of volumeFootprintCells(p))for(let dir=0;dir<4;dir++){const n=volumeGridNeighbor(c,dir);if(!n||own.has(key(n)))continue;edges++;const q=cells.get(key(n));if(q&&q!==p)weight+=OCCLUSION[q.kind]??.75;}
 const open=edges?clamp(1-weight/edges,0,1):1,coefficient=FURNACE_PASSIVE_KW_K+FURNACE_VENT_KW_K*open;
 return {open,coefficient,relative:coefficient/(FURNACE_PASSIVE_KW_K+FURNACE_VENT_KW_K)};
}
function cachedClearance(plan,p){let r=plan.clearances.get(p);if(!r){r=clearance(plan.cells,p);if(plan.layout.some(e=>e.p===p))plan.clearances.set(p,r);}return r;}
export function volumeFurnaceClearance(units,p){return cachedClearance(thermalOccupancy(units),p);}
function coolerStatus(plan,p){const target=plan.pairs.get(p),open=cachedClearance(plan,p).open,water=Math.max(0,Math.min(VOLUME_COOLANT_CAPACITY,p.water??0)),temperature=volumeCoolantTemperature(p);
 const blocked=!p.enabled||p.hp<=0?'off':!target?(plan.contacts.get(p)?.size?'paired':'no-furnace'):water<VOLUME_COOLANT_CAPACITY?'dry':!p.powered?'no-power':open<=VOLUME_COOLER_MIN_OPEN?'blocked':null;
 const mode=blocked??(temperature<COOLANT_MIN_C-.01?'warming':p.process==='overheat'?'overheat':p.process==='cooling'&&p.elapsed>0?'cooling':'standby');
 const transfer=mode==='cooling'?Math.max(0,p.elapsed??0)/1000:0,extra=transfer/Math.max(1,volumeFurnaceTemperature(target)+32);
 return {target,open,water,temperature,mode,transfer,extra,blocked};
}
export function volumeCoolerStatus(units,p){return coolerStatus(thermalOccupancy(units),p);}
export function volumeCoolerPreview(units,p){const plan=thermalOccupancy(units),found=new Set();for(const cell of volumeFootprintCells(p))for(let dir=0;dir<4;dir++){const n=volumeGridNeighbor(cell,dir),f=n&&plan.cells.get(key(n));if(f?.kind==='furnace')found.add(f);}return {available:[...found].some(f=>!plan.pairs.has(f)),adjacent:found.size,open:clearance(plan.cells,p).open};}
export function volumeFurnaceCooling(units,p){const plan=thermalOccupancy(units),base=cachedClearance(plan,p),cooler=plan.pairs.get(p),assisted=cooler?volumeCoolerStatus(units,cooler):null;return {...base,cooler,assisted,combined:base.coefficient+(assisted?.extra??0)};}

export const volumeFurnaceTemperature=p=>Number.isFinite(p?.thermalD)?p.thermalD/10:-32;
const rateAt=t=>clamp((FURNACE_STOP_C-t)/(FURNACE_STOP_C-FURNACE_DERATE_C),0,1);
export const volumeFurnaceRate=p=>!p?.volumeGrid?1:rateAt(volumeFurnaceTemperature(p));
function ambientAt(world,p){const point=volumeUnitCenter(world,p);return point?volumeTemperature(world,point):-32;}
export function restoreVolumeThermal(world,p){if(!p.volumeGrid)return;const ambient=ambientAt(world,p);
 if(p.kind==='cooler'){p.water=Math.max(0,Math.min(VOLUME_COOLANT_CAPACITY,Number.isSafeInteger(p.water)?p.water:0));p.process='';p.elapsed=0;p.coolingWorkMs=Math.max(0,Math.min(10000,Number.isFinite(p.coolingWorkMs)?p.coolingWorkMs:0));p.coolantE=clamp(Number.isFinite(p.coolantE)&&p.water===VOLUME_COOLANT_CAPACITY?p.coolantE:fluidEnergy(ambient),fluidEnergy(ambient),fluidEnergy(120));p.thermalD=fluidTemp(p.coolantE)*10;return;}
 if(p.kind==='furnace')p.thermalD=clamp(Number.isFinite(p.thermalD)?p.thermalD:ambient*10,ambient*10,1800);
}
// Integrate a finite insulated water circuit, including melting energy. The
// thermostat bypasses the radiator while thawing, and throttles external
// heat rejection at 5 C to prevent freezing. Heat removed from the furnace
// enters the fluid, then leaves through its radiator; it is not deleted.
function stepCooler(plan,c,ambient,seconds){const s=coolerStatus(plan,c),cold=fluidEnergy(ambient),warm=Math.max(fluidMin,cold);let energy=Number.isFinite(c.coolantE)?clamp(c.coolantE,cold,fluidEnergy(120)):cold;
 if(s.water<VOLUME_COOLANT_CAPACITY)energy=cold;
 const t=fluidTemp(energy),loss=COOLANT_INSULATION_KW_K*(t-ambient);let transfer=0,heater=0,pump=0,radiated=0,mode=s.blocked;
 if(!mode){if(energy<warm-1e-6){mode='warming';heater=Math.max(0,Math.min(COOLANT_HEATER_KW,(warm-energy)/seconds+loss));}
  else if(t>=75){mode='overheat';radiated=Math.max(0,Math.min(VOLUME_COOLER_RADIATOR_KW_K*s.open*Math.max(0,t-ambient),(energy-warm)/seconds-loss));}
  else{const delta=volumeFurnaceTemperature(s.target)-t;transfer=Math.max(0,Math.min(24,COOLANT_COUPLING_KW_K*delta*clamp((delta-2)/4,0,1),FURNACE_HEAT_CAPACITY*Math.max(0,delta)/seconds));
   if(transfer>.1){mode='cooling';pump=VOLUME_COOLER_PUMP_HEAT_KW;radiated=Math.max(0,Math.min(VOLUME_COOLER_RADIATOR_KW_K*s.open*Math.max(0,t-ambient),transfer+pump+(energy-warm)/seconds-loss));}
   else{mode='standby';transfer=0;heater=Math.max(0,Math.min(COOLANT_HEATER_KW,(warm-energy)/seconds+loss));}
  }
 }
 c.coolantE=clamp(energy+seconds*(transfer+pump+heater-radiated-loss),cold,fluidEnergy(120));c.thermalD=fluidTemp(c.coolantE)*10;c.process=mode;c.elapsed=Math.round(transfer*1000);return {target:s.target,transfer};
}
// Cooling continues with no job, no power or a removed base core. Small
// substeps keep the coupled fluid/casing model stable for larger test ticks.
export function advanceVolumeThermal(world,units,dt,{programme=null,powerOverride=false}={}){if(!world||!Number.isFinite(dt)||dt<=0)return;
 if(dt>100){for(let left=dt;left>0;left-=100)advanceVolumeThermal(world,units,Math.min(100,left),{programme,powerOverride});return;}
 const plan=thermalOccupancy(units),seconds=dt/1000;
 const ambientOf=p=>{let ambient=plan.ambient.get(p);if(ambient===undefined){ambient=ambientAt(world,p);plan.ambient.set(p,ambient);}return ambient;};
 const assistance=new Map();for(const c of plan.coolers){const s=stepCooler(plan,c,ambientOf(c),seconds);if(s.transfer>0)assistance.set(s.target,s.transfer);}
 for(const p of plan.furnaces){const ambient=ambientOf(p),base=cachedClearance(plan,p),transfer=assistance.get(p)??0,k=base.coefficient;
  const prev=Number.isFinite(p.thermalD)?clamp(p.thermalD/10,ambient,180):ambient,rate=rateAt(prev),job=p.hp>0&&p.powered&&p.enabled?smeltingJob(p):null,heat=job?(job.rejectKW??FURNACE_REJECT_KW)*rate:0,eq=ambient+(heat-transfer)/k;
  p.thermalD=clamp((eq+(prev-eq)*Math.exp(-k*seconds/FURNACE_HEAT_CAPACITY))*10,ambient*10,1800);
  const c=plan.pairs.get(p);if(c&&transfer>0&&job&&rate>0&&!powerOverride){c.coolingWorkMs=Math.min(10000,(c.coolingWorkMs??0)+dt);if(c.coolingWorkMs>=10000&&programme?.coolingVerified!==1)recordVolumeEvidence(programme,'coolingVerified');}
 }
}
