import {test} from 'node:test';import assert from 'node:assert/strict';
import {journalState} from './expedition-journal.js';
test('journal is derived from real solo and server progress, not an independent checklist',()=>{
 const scene={expedition:{sample:{stage:'installed'},levels:{1:{roomEvents:new Set(['x'])},2:{roomEvents:new Set(['y'])}}},gear:{suit:2,cutter:1},surfaceFinds:[{collected:true},{collected:false}],units:[{kind:'machine',enabled:true},{kind:'turret',powered:true},{kind:'feeder'}]};
 let j=journalState(scene);assert.equal(j.depth,2);assert.equal(j.roomClaims,2);assert.equal(j.finds,1);assert.equal(j.goals[0].done,true);assert.equal(j.goals[1].done,true);assert.equal(j.goals[2].done,false);
 scene.snapshot={cave:{expedition:{stage:'carried'},expeditionSummary:{depths:[1,2,3],roomClaims:7},surfaceFinds:[{collected:true}],rocketModules:1}};j=journalState(scene);assert.equal(j.depth,3);assert.equal(j.roomClaims,7);assert.equal(j.goals[1].done,false);assert.equal(j.goals[2].done,true);assert.equal(j.modules,1);
});
