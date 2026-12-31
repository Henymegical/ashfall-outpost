import test from 'node:test';
import assert from 'node:assert/strict';
import {createVolumeProgramme,recordVolumeEvidence,createVolumeSurvey,surveyMining,updateVolumeSurvey,volumeProgrammeStages} from './volume-programme.js';
test('physical programme counters are bounded and unknown evidence ignored',()=>{
 const p=createVolumeProgramme({handMined:999,drilled:-4,depth:NaN,whatever:20});assert.equal(p.handMined,12);assert.equal(p.drilled,0);assert.equal(p.depth,0);assert.ok(!('whatever' in p));
 recordVolumeEvidence(p,'drilled',100);assert.equal(p.drilled,16);recordVolumeEvidence(p,'unknown',3);assert.ok(!('unknown' in p));
});
test('a survey credits only a walked deep mined return, not teleport or death',()=>{
 const p=createVolumeProgramme(),s=createVolumeSurvey({},[0,0,3072]);
 updateVolumeSurvey(p,s,[0,0,3072],0);
 updateVolumeSurvey(p,s,[60,0,3020],50);updateVolumeSurvey(p,s,[100,0,2940],130);
 surveyMining(s,130,{stone:4});updateVolumeSurvey(p,s,[100,0,2940],130);
 updateVolumeSurvey(p,s,[60,0,3020],50);assert.equal(p.returnedSurveys,0);
 assert.equal(updateVolumeSurvey(p,s,[0,0,3072],0),true);assert.equal(p.returnedSurveys,1);
 updateVolumeSurvey(p,s,[60,0,3020],50);updateVolumeSurvey(p,s,[100,0,2940],130);surveyMining(s,130,{stone:4});
 assert.equal(updateVolumeSurvey(p,s,[0,0,3072],0,{discontinuity:true}),false);assert.equal(p.returnedSurveys,1);
 assert.equal(updateVolumeSurvey(p,s,[0,0,3072],0),false);
});
test('early programme stages use only the permitted eight building types and real power',()=>{
 const p=createVolumeProgramme({handMined:8,depth:130,returnedSurveys:1,drilled:8,smelted:4,factoryExported:4,storedByBelt:4,turretKills:1,defendedWaves:1,deepHematiteReturned:2,deepGraphiteReturned:1,ironProduced:1,ironDelivered:1}),units=['machine','drill','furnace','turret'].map(kind=>({kind,powered:true,hp:3}));
 assert.ok(volumeProgrammeStages(p,units).slice(0,5).every(s=>s.done));assert.equal(volumeProgrammeStages(p,units)[5].done,false);units.push({kind:'freight',powered:true,hp:3});recordVolumeEvidence(p,'haulMaterialDelivered',8);assert.equal(volumeProgrammeStages(p,units)[5].done,true);
 assert.equal(volumeProgrammeStages(p,units,{powerOverride:true})[1].done,false);assert.equal(volumeProgrammeStages(p,units,{powerOverride:true})[5].done,false);
 units[2].powered=false;assert.equal(volumeProgrammeStages(p,units)[2].done,false);
});
