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
