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
