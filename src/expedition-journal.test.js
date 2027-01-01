import {test} from 'node:test';import assert from 'node:assert/strict';
import {journalState} from './expedition-journal.js';
test('journal is derived from real solo and server progress, not an independent checklist',()=>{
 const scene={expedition:{sample:{stage:'installed'},levels:{1:{roomEvents:new Set(['x'])},2:{roomEvents:new Set(['y'])}}},gear:{suit:2,cutter:1},surfaceFinds:[{collected:true},{collected:false}],units:[{kind:'machine',enabled:true},{kind:'turret',powered:true},{kind:'feeder'}]};
 let j=journalState(scene);assert.equal(j.depth,2);assert.equal(j.roomClaims,2);assert.equal(j.finds,1);assert.equal(j.goals[0].done,true);assert.equal(j.goals[1].done,true);assert.equal(j.goals[2].done,false);
 scene.snapshot={cave:{expedition:{stage:'carried'},expeditionSummary:{depths:[1,2,3],roomClaims:7},surfaceFinds:[{collected:true}],rocketModules:1}};j=journalState(scene);assert.equal(j.depth,3);assert.equal(j.roomClaims,7);assert.equal(j.goals[1].done,false);assert.equal(j.goals[2].done,true);assert.equal(j.modules,1);
});

test('spherical journal describes actual physical milestones, not obsolete lifts or rocket unlocks',()=>{
 const scene={volumeMode:true,snapshot:{research:{volume:{handMined:8,depth:160,returnedSurveys:1}}},units:[]};const j=journalState(scene);assert.equal(j.volume,true);assert.equal(j.depth,160);assert.equal(j.returned,1);assert.equal(j.goals[0].done,true);assert.equal(j.stageCount,18);assert.equal(j.structuralLead,false);assert.equal(j.goals[4].title,'Первая шахта');assert.equal(j.goals[4].done,false);assert.equal(j.goals[5].title,'Грузовая линия');assert.equal(j.goals[5].done,false);assert.ok(!JSON.stringify(j).includes('подъёмник'));
 Object.assign(scene.snapshot.research.volume,{deepHematiteReturned:2,deepGraphiteReturned:1,ironProduced:1,ironDelivered:1});assert.equal(journalState(scene).goals[4].done,true);Object.assign(scene.snapshot.research.volume,{cellDelivered:2,circuitDelivered:2});assert.equal(journalState(scene).structuralLead,true);
});

test('spherical journal displays only actual valid material records with canonical biome names',()=>{
 const scene={volumeMode:true,snapshot:{research:{volume:{catalogue:{ore:{manual:2,drilled:1,minDepth:1,maxDepth:20,firstBiome:'garden',deepBiome:'garden'},evil:{manual:2,firstBiome:'garden',deepBiome:'garden'}}}}},units:[]};
 const j=journalState(scene);assert.equal(j.catalogue.length,1);assert.equal(j.catalogue[0].name,'Реголит');assert.equal(j.catalogue[0].firstBiome,'Споровые сады');assert.equal(j.catalogue[0].manual,2);
});

test('departure remains a completed historic milestone when live equipment disappears; optional gear is not a launch gate',()=>{
 const scene={volumeMode:true,snapshot:{research:{volume:{firstDeparture:1}}},units:[],gear:{suit:0,cutter:0}};
 const j=journalState(scene);assert.equal(j.finished,true);assert.equal(j.missionMode,'departed');assert.equal(j.missionStage,4);assert.equal(j.missionTitle,'Экспедиция отправлена');assert.ok(j.missionDetail.includes('сохранён'));assert.ok(j.goals.some(g=>g.title==='Первый научный запуск'&&g.done));
 const unfinished=journalState({...scene,snapshot:{research:{volume:{firstDeparture:0}}},units:[{kind:'missionyard',missionStage:4,process:'qualified',hp:100,powered:true}]});assert.equal(unfinished.finished,false);assert.equal(unfinished.missionTitle,'Готовность подтверждена');assert.ok(unfinished.missionDetail.includes('требует твоей команды'));
});
