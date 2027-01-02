import test from 'node:test';import assert from 'node:assert/strict';import {volumeMissionRemainingLedger} from './volume-mission-ledger.js';
const get=(rows,key)=>rows.find(r=>r.key===key);
test('expedition ledger includes actual future component batches and the yard kit only if not crafted',()=>{
 const empty=volumeMissionRemainingLedger();assert.equal(get(empty,'structuralFrame').needed,12);assert.equal(get(empty,'steel').needed,6);assert.equal(get(empty,'mechanism').needed,5);assert.equal(get(empty,'metal').needed,4);
 const kit=volumeMissionRemainingLedger({stock:{missionyard:1}});assert.equal(get(kit,'structuralFrame').needed,10);assert.equal(get(kit,'steel').needed,4);assert.equal(get(kit,'mechanism').needed,4);assert.equal(get(kit,'metal'),undefined);
});
test('ledger subtracts completed stages and counts physical buffers, live shared crates and only personal cargo',()=>{
 const yard={kind:'missionyard',hp:100,missionStage:1,structuralFrame:1},units=[yard,{kind:'crate',hp:100,structuralFrame:2},{kind:'crate',hp:0,structuralFrame:99},{kind:'belt',hp:100,structuralFrame:9},{kind:'assembler',hp:100,structuralFrame:3}];
 const rows=volumeMissionRemainingLedger({yard,units,bag:{structuralFrame:1}});assert.deepEqual(get(rows,'structuralFrame'),{key:'structuralFrame',needed:6,loaded:1,carried:1,stored:2,missing:2});assert.equal(get(rows,'steel'),undefined);assert.deepEqual(volumeMissionRemainingLedger({yard:{...yard,missionStage:4}}),[]);assert.deepEqual(volumeMissionRemainingLedger({finished:true}),[]);
});
import {volumeMissionProductionPlan} from './volume-mission-ledger.js';
test('early expedition inventory estimate reserves direct parts before expanding fictional game batches and counts surplus once',()=>{
 const empty=volumeMissionProductionPlan();assert.equal(get(empty.manufacture,'steel').quantity,30);assert.equal(get(empty.manufacture,'mechanism').quantity,17);assert.equal(get(empty.manufacture,'iron').quantity,94);assert.equal(get(empty.manufacture,'wire').quantity,24);assert.equal(get(empty.raw,'hematite').quantity,188);
 const supplied=volumeMissionProductionPlan({bag:{steel:6,iron:10,hematite:20},units:[{kind:'crate',hp:100,wire:5},{kind:'crate',hp:0,iron:1000},{kind:'assembler',hp:100,iron:1000}]});assert.equal(get(supplied.manufacture,'steel').quantity,24);assert.equal(get(supplied.manufacture,'iron').quantity,72);assert.equal(get(supplied.raw,'hematite').quantity,124);assert.equal(get(supplied.manufacture,'wire').quantity,20);
 assert.deepEqual(volumeMissionProductionPlan({finished:true}),{manufacture:[],raw:[]});
});
test('yard loaded components are allocated to their own remaining steps but inaccessible surplus does not feed the workshop',()=>{
 const yard={kind:'missionyard',hp:100,missionStage:1,structuralFrame:6,mechanism:110},plan=volumeMissionProductionPlan({yard,units:[yard]});assert.equal(get(plan.manufacture,'structuralFrame'),undefined);assert.equal(get(plan.manufacture,'mechanism'),undefined);assert.ok(get(plan.manufacture,'wire').quantity>=4);assert.ok(!plan.raw.some(x=>x.key==='steel'));
});
import {volumeMissionStockLocations} from './volume-mission-ledger.js';
import {createPlanetVolume} from '../shared/simulation/planet-volume.js';
import {volumeUnitCenter} from '../shared/simulation/volume-grid.js';
test('stock shortcut chooses the nearest live warehouse with the exact selected material',()=>{
 const w=createPlanetVolume(7),a={id:'a',kind:'crate',volumeGrid:true,x:3104,y:3008,w:64,h:32,hp:100,steel:2},b={...a,id:'b',x:3600,steel:9},dead={...a,id:'dead',hp:0,steel:100},empty={...a,id:'empty',steel:0};const rows=[{key:'steel'}],position=volumeUnitCenter(w,a);let data=volumeMissionStockLocations(rows,[b,dead,empty,a],position,w.radius);assert.equal(data.steel.id,'a');assert.equal(data.steel.quantity,2);assert.equal(data.steel.stores,2);a.steel=0;data=volumeMissionStockLocations(rows,[a,b,dead,empty],position,w.radius);assert.equal(data.steel.id,'b');assert.equal(data.steel.quantity,9);b.hp=0;assert.deepEqual(volumeMissionStockLocations(rows,[a,b,dead,empty],position,w.radius),{});
});
