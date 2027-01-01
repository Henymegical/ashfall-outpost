import {volumeGridToRadial} from './volume-grid.js';
import {VOLUME_RADIUS,vdot} from './planet-volume.js';

// First planetary network budget: nominal kW for reserved equipment load,
// not a claim of simulated real-world thermodynamics. Reserving nameplate
// load avoids brown-out oscillation as an empty line begins to carry cargo.
// A generator serves only its spherical field and cannot be counted twice.
export const VOLUME_POWER_RADIUS=480,VOLUME_GENERATOR_CAPACITY=240,VOLUME_RESERVE_CAPACITY_KW=96;
const threshold=Math.cos(VOLUME_POWER_RADIUS/VOLUME_RADIUS);
const enabled=p=>Boolean(p.enabled&&p.hp>0);
const DECK=Object.freeze({relay:6,belt:1,crate:1,drill:18,furnace:30,freight:24,feeder:4,turret:6,lamp:0,machine:0,battery:2,synth:22,assembler:14,fabricator:28,medbay:3,repairbay:7,dampener:5,workbench:2,beacon:4,caveprobe:16,dock:24});
export const volumePowerDemand=p=>DECK[p?.kind]??2;
const radialCache=new WeakMap();
const radial=p=>{
 if(!p||typeof p!=='object')return null;const key=[p.x,p.y,p.w,p.h].join(':'),old=radialCache.get(p);if(old?.key===key)return old.value;
 const value=volumeGridToRadial(p.x+(p.w??32)/2,p.y+(p.h??32)/2);radialCache.set(p,{key,value});return value;
};
export function volumePowerInRange(a,b){const ra=radial(a),rb=radial(b);return !!ra&&!!rb&&vdot(ra,rb)>=threshold-1e-10;}
const priority=p=>p.kind==='relay'?0:p.kind==='turret'?1:p.kind==='freight'?2:3;
const cmp=(a,b)=>a===b?0:a<b?-1:1;
const order=(a,b)=>a.x-b.x||a.y-b.y||cmp(String(a.kind),String(b.kind))||cmp(String(a.id??''),String(b.id??''));
// This is also the read-only UI planner; the same authoritative allocation
// is used by supply(). Assign scarce one-field loads before flexible loads,
// then choose remaining capacity, proximity and a stable physical order.
function computeVolumePowerPlan(units,override=false){
 const active=units.filter(enabled),core=active.some(p=>p.volumeGrid&&p.kind==='relay');
 const sources=active.filter(p=>p.volumeGrid&&(p.kind==='machine'||p.kind==='battery'&&p.elapsed>0)).sort(order).map(unit=>({unit,point:radial(unit),capacity:unit.kind==='machine'?VOLUME_GENERATOR_CAPACITY:VOLUME_RESERVE_CAPACITY_KW,used:0,consumers:0,unserved:0})).filter(s=>s.point);
 const online=Boolean(override)||(core&&sources.length>0),assignments=new Map(),loads=[];
 for(const unit of units){const demand=volumePowerDemand(unit);if(!enabled(unit)){assignments.set(unit,{state:'off',demand,powered:false});continue;}
  if(override||unit.kind==='machine'||unit.kind==='lamp'){assignments.set(unit,{state:override?'override':'autonomous',demand:0,powered:true});continue;}
  if(!online){assignments.set(unit,{state:'no-grid',demand,powered:false});continue;}
  const at=radial(unit),reachable=at?sources.map(s=>({source:s,dot:vdot(at,s.point)})).filter(s=>s.dot>=threshold-1e-10):[];
  if(!reachable.length){assignments.set(unit,{state:'out-of-range',demand,powered:false});continue;}
  loads.push({unit,demand,reachable});
 }
 loads.sort((a,b)=>priority(a.unit)-priority(b.unit)||a.reachable.length-b.reachable.length||order(a.unit,b.unit));
 for(const {unit,demand,reachable} of loads){
  const feasible=reachable.filter(r=>r.source.capacity-r.source.used>=demand).sort((a,b)=>(b.source.capacity-b.source.used)-(a.source.capacity-a.source.used)||b.dot-a.dot||order(a.source.unit,b.source.unit));
  if(!feasible.length){for(const r of reachable)r.source.unserved++;assignments.set(unit,{state:'capacity',demand,powered:false});continue;}
  const source=feasible[0].source;source.used+=demand;source.consumers++;assignments.set(unit,{state:'powered',demand,powered:true,source:source.unit});
 }
 return {online,sources,assignments};
}
// Nameplate loads do not change with cargo every frame. Reuse an allocation
// while enabled state, topology, or reserve availability have not changed.
const plans=new WeakMap();
const entry=p=>({unit:p,kind:p.kind,x:p.x,y:p.y,w:p.w,h:p.h,id:p.id,volumeGrid:Boolean(p.volumeGrid),on:enabled(p),reserve:p.kind==='battery'&&p.elapsed>0});
const same=(e,p)=>e.unit===p&&e.kind===p.kind&&e.x===p.x&&e.y===p.y&&e.w===p.w&&e.h===p.h&&e.id===p.id&&e.volumeGrid===Boolean(p.volumeGrid)&&e.on===enabled(p)&&e.reserve===(p.kind==='battery'&&p.elapsed>0);
export function volumePowerPlan(units,override=false){const old=plans.get(units);if(old&&old.override===Boolean(override)&&old.layout.length===units.length&&units.every((p,i)=>same(old.layout[i],p)))return old.plan;const plan=computeVolumePowerPlan(units,override);plans.set(units,{override:Boolean(override),layout:units.map(entry),plan});return plan;}
// A cheap aggregate HUD read of the authoritative powered flags. Detailed
// per-source shortages are shown in the individual generator inspection.
export function volumePowerSummary(units){let capacity=0,used=0,powered=0,eligible=0;for(const p of units){if(!enabled(p))continue;eligible++;if(p.powered)powered++;if(p.volumeGrid&&p.kind==='machine')capacity+=VOLUME_GENERATOR_CAPACITY;else if(p.volumeGrid&&p.kind==='battery'&&p.elapsed>0)capacity+=VOLUME_RESERVE_CAPACITY_KW;if(p.powered&&p.kind!=='machine'&&p.kind!=='lamp')used+=volumePowerDemand(p);}return {capacity,used,powered,eligible};}
export function supplyVolumePower(units,override=false){const plan=volumePowerPlan(units,override);for(const unit of units)unit.powered=Boolean(plan.assignments.get(unit)?.powered);return plan.online;}
