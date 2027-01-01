import test from 'node:test';
import assert from 'node:assert/strict';
import {unit,supply} from './factory.js';
import {volumePowerInRange} from './volume-power.js';
import {volumeGridNeighbor,canonicalVolumeCell} from './volume-grid.js';

const U=(kind,x,y)=>({...unit(kind,x,y),volumeGrid:true});
test('normal spherical power is local and can be extended by a second physical generator',()=>{
 const core=U('relay',2880,3040),gen=U('machine',3008,2944),near=U('drill',3200,3136),far=U('furnace',4000,3104),opposite=U('belt',19456,11264),list=[core,gen,near,far,opposite];
 assert.equal(supply(list),true);assert.equal(near.powered,true);assert.equal(far.powered,false);assert.equal(opposite.powered,false);
 const extension=U('machine',3968,3008);list.push(extension);supply(list);assert.equal(far.powered,true);assert.equal(opposite.powered,false);
 gen.enabled=false;supply(list);assert.equal(near.powered,false);assert.equal(far.powered,true);
 core.enabled=false;assert.equal(supply(list),false);assert.equal(far.powered,false);
 supply(list,true);assert.equal(far.powered,true);assert.equal(opposite.powered,true);assert.equal(gen.powered,false);
});
test('power uses actual spherical distance across chart seams, not atlas coordinates',()=>{
 const a=canonicalVolumeCell([1,0,1]),b=[0,1,2,3].map(d=>volumeGridNeighbor(a,d)).find(q=>q.face!==a.face);
 assert.ok(b&&Math.hypot(a.x-b.x,a.y-b.y)>1000);
 assert.ok(volumePowerInRange({...a,w:32,h:32},{...b,w:32,h:32}));
 const c=canonicalVolumeCell([-1,0,-1]);assert.equal(volumePowerInRange({...a,w:32,h:32},{...c,w:32,h:32}),false);
});

test('finite local generator capacity, stable allocation, and a second real field restore work',async()=>{
 const {volumePowerPlan,VOLUME_GENERATOR_CAPACITY}=await import('./volume-power.js');const core=U('relay',2880,3040),gen=U('machine',3008,2944),loads=[];
 for(let y=2880;y<=3168;y+=64)for(let x=3072;x<=3328;x+=64)loads.push(U('furnace',x,y));
 const list=[core,gen,...loads],first=volumePowerPlan(list);assert.equal(supply(list),true);assert.ok(first.sources[0].used<=VOLUME_GENERATOR_CAPACITY&&first.sources[0].unserved>0);assert.ok(first.assignments.get(core).powered);const initial=loads.filter(p=>p.powered);assert.ok(initial.length<loads.length&&initial.length>4);assert.equal(volumePowerPlan(list),first);
 supply([...list].reverse());assert.deepEqual(loads.filter(p=>p.powered),initial,'array order cannot alter reservation');
 const rejected=loads.find(p=>first.assignments.get(p).state==='capacity');assert.ok(rejected);assert.equal(first.assignments.get(rejected).powered,false);
 const extra=U('machine',3264,2944);list.push(extra);supply(list);const second=volumePowerPlan(list);assert.equal(second.sources.length,2);assert.ok(loads.filter(p=>p.powered).length>initial.length);assert.ok(second.sources.every(s=>s.used<=s.capacity));assert.equal([...second.sources].reduce((n,s)=>n+s.used,0),[...second.assignments.values()].filter(a=>a.state==='powered').reduce((n,a)=>n+a.demand,0));
 const before=loads.filter(p=>p.powered).length;extra.enabled=false;supply(list);assert.ok(loads.filter(p=>p.powered).length<before);supply(list,true);assert.ok(loads.every(p=>p.powered));assert.equal(extra.powered,false);
});

test('spherical accumulator conserves finite energy, prefers generators, uses only spare local input and does not self-charge',async()=>{
 const {advanceEnergy}=await import('./factory.js');const {volumePowerPlan,volumeBatteryEnergy,VOLUME_BATTERY_ENERGY_KJ,VOLUME_BATTERY_EFFICIENCY}=await import('./volume-power.js');
 const core=U('relay',2880,3040),gen=U('machine',3040,2944),store=U('battery',3136,3040),furnace=U('furnace',3072,3136),far=U('battery',4608,3104),list=[core,gen,store,furnace,far];
 assert.equal(store.elapsed,0);advanceEnergy(list,1000);let plan=volumePowerPlan(list);assert.equal(volumeBatteryEnergy(store),60*VOLUME_BATTERY_EFFICIENCY);assert.equal(far.elapsed,0);assert.equal(plan.assignments.get(furnace).source,gen);assert.equal(plan.storage.get(store).input,60);assert.equal(plan.sources.find(s=>s.unit===gen).used,96);assert.equal(plan.sources.find(s=>s.unit===store).used,0);
 const start=store.elapsed;advanceEnergy(list,1000,true);assert.equal(store.elapsed,start);gen.enabled=false;advanceEnergy(list,1000);assert.equal(store.elapsed,start-36);assert.ok(core.powered&&furnace.powered);assert.equal(far.elapsed,0);assert.equal(volumePowerPlan(list).storage.get(store).input,0);
 core.enabled=false;const stopped=store.elapsed;advanceEnergy(list,1000);assert.equal(store.elapsed,stopped);core.enabled=true;gen.enabled=true;store.elapsed=VOLUME_BATTERY_ENERGY_KJ-1;advanceEnergy(list,50);assert.equal(store.elapsed,VOLUME_BATTERY_ENERGY_KJ);assert.equal(volumePowerPlan(list).storage.get(store).input,0);
 // With generator fully occupied, charge never pulls from a reserve. Once
 // the generator stops, the reserve spends only assigned output for the tick.
 gen.enabled=false;store.elapsed=3.6;advanceEnergy(list,100);assert.ok(Math.abs(store.elapsed)<1e-8);assert.ok(core.powered&&furnace.powered);advanceEnergy(list,100);assert.equal(furnace.powered,false);assert.equal(core.powered,false);assert.ok(store.elapsed>=0);
});
test('battery dispatch is bounded under overload, discharging storage cannot charge nearby empty storage',async()=>{
 const {advanceEnergy}=await import('./factory.js');const {volumePowerPlan}=await import('./volume-power.js');const core=U('relay',2880,3040),gen=U('machine',3040,2944),a=U('battery',3136,3040),b=U('battery',3072,3040),loads=[];a.elapsed=500;
 for(let y=2880;y<=3168;y+=64)for(let x=3072;x<=3328;x+=64)loads.push(U('furnace',x,y));const list=[core,gen,a,b,...loads];let plan=volumePowerPlan(list);assert.ok(plan.storage.get(a).output>0);assert.ok(plan.sources.every(s=>s.used<=s.capacity+1e-8));const issued=plan.storage.get(a).output;advanceEnergy(list,50);assert.equal(a.elapsed,500-issued*.05);assert.equal(plan.storage.get(a).input,0);assert.ok(b.elapsed<=60*.90*.05+1e-8);gen.enabled=false;b.elapsed=0;const energy=a.elapsed;plan=volumePowerPlan(list);assert.equal(plan.storage.get(b).input,0);advanceEnergy(list,50);assert.ok(a.elapsed<energy);assert.equal(b.elapsed,0);assert.ok(loads.filter(p=>p.powered).length<=3);
});

test('last discharged pulse remains a truthful HUD rate even when stored energy reaches zero this tick',async()=>{
 const {advanceEnergy}=await import('./factory.js');const {volumePowerSummary}=await import('./volume-power.js');const core=U('relay',2880,3040),b=U('battery',3008,3040);b.elapsed=.6;const list=[core,b];advanceEnergy(list,100);assert.ok(core.powered);assert.equal(b.elapsed,0);const s=volumePowerSummary(list);assert.ok(s.capacity>=s.used&&s.used===6);advanceEnergy(list,100);assert.equal(core.powered,false);
});
