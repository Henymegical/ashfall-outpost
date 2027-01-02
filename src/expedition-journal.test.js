import {test} from 'node:test';import assert from 'node:assert/strict';
import {journalState} from './expedition-journal.js';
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

test('field guide follows real missing milestones and does not invent a mandatory order',()=>{
 const scene={snapshot:{research:{volume:{}}},units:[]};let v=journalState(scene);assert.equal(v.guidance.number,1);assert.equal(v.guidance.title,'Геологоразведка');assert.equal(v.guidance.value,0);assert.equal(v.guidance.needed,8);assert.ok(v.guidance.action.includes('F'));
 Object.assign(scene.snapshot.research.volume,{handMined:8,depth:160,returnedSurveys:1,deepHematiteReturned:2,deepGraphiteReturned:1,ironProduced:1,ironDelivered:1});v=journalState(scene);assert.equal(v.guidance.number,2);assert.ok(v.guidance.action.includes('генератор'));assert.equal(v.goals[4].done,true,'later actual achievements stay completed');
 scene.powerOverride=true;v=journalState(scene);assert.equal(v.guidance.testPower,true);assert.equal(v.guidance.number,2);
 scene.snapshot.research.volume.firstDeparture=1;assert.equal(journalState(scene).guidance,null,'historic departure is not replaced by a missing live structure');
});

test('Rift journal shows its own actual five survey steps, not the first-world rocket programme',()=>{
 const scene={snapshot:{research:{volume:{firstDeparture:0}},volumeRift:{progress:{pumpUsed:true,archiveCleared:true,archive:true,gallery:false,complete:false}}},units:[]};let data=journalState(scene);assert.equal(data.rift,true);assert.equal(data.stageCount,5);assert.equal(data.stagesDone,3);assert.equal(data.guidance.title,'Верхняя галерея');assert.equal(data.missionLedger.length,0);assert.ok(!data.finished);
 scene.snapshot.volumeRift.progress.gallery=true;scene.snapshot.volumeRift.progress.complete=true;data=journalState(scene);assert.ok(data.finished);assert.equal(data.stagesDone,5);assert.equal(data.guidance,null);
});
test('manufacturing plan appears when structural work unlocks, not only after the yard is already unlocked',()=>{
 const scene={snapshot:{research:{volume:{circuitDelivered:2,cellDelivered:2}},bag:{iron:10}},units:[{kind:'crate',hp:100,steel:6}]};let data=journalState(scene);assert.ok(data.structuralLead);assert.ok(data.missionLedger.length);assert.equal(data.missionPlan.manufacture.find(r=>r.key==='steel').quantity,24);assert.equal(data.missionPlan.manufacture.find(r=>r.key==='iron').quantity,72);
 scene.snapshot.research.volume.firstDeparture=1;data=journalState(scene);assert.equal(data.missionLedger.length,0);assert.equal(data.missionPlan,null);
});
