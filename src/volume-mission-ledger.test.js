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
