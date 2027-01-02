import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlanetVolume,sampleVolumeDensity} from '../shared/simulation/planet-volume.js';
import {RIFT_PROFILE,surveyRiftBasins} from '../shared/simulation/volume-rift-facility.js';
import {riftWaterMesh,riftPanelMesh,riftPipeMesh} from './volume-rift-visual.js';
test('water triangles follow surveyed radial geometry at the requested level, panel is bounded',()=>{
 const w=createPlanetVolume(7,{profile:RIFT_PROFILE}),f=w.riftFacility,s=surveyRiftBasins(f,p=>sampleVolumeDensity(w,p)),cols=s.columns.get('archive');
 assert.equal(riftWaterMesh(f,cols,-220+f.offset).vertices.length,0);
 const m=riftWaterMesh(f,cols,-115+f.offset);assert.ok(m.vertices.length>0&&m.opacity<1&&m.vertices.length%18===0);
 for(let i=0;i<m.vertices.length;i+=6)assert.ok(Math.abs(Math.hypot(...m.vertices.slice(i,i+3))-(w.radius-115+f.offset))<.01);
 const a=riftPanelMesh(f.pumpPanel),b=riftPanelMesh(f.pumpPanel,true);assert.ok(a.vertices.length>0&&a.vertices.every(Number.isFinite));assert.notDeepEqual(a.vertices,b.vertices);const pipes=riftPipeMesh(f,p=>sampleVolumeDensity(w,p));assert.ok(pipes.vertices.length>0&&pipes.vertices.every(Number.isFinite));
});

import {riftSurveyObjective} from './volume-rift-visual.js';
test('Rift route guidance advances across the actual archive ramp, dry bridge and return',()=>{
 const world=createPlanetVolume(7,{profile:RIFT_PROFILE}),f=world.riftFacility,progress={pumpUsed:true,archiveCleared:true,archive:true};
 assert.deepEqual(riftSurveyObjective(f,progress,f.surveyStations.archive).point,f.surveyWaypoints.archiveRampBottom);assert.deepEqual(riftSurveyObjective(f,progress,f.surveyWaypoints.archiveRamp).point,f.surveyWaypoints.bridge);assert.deepEqual(riftSurveyObjective(f,progress,f.surveyWaypoints.bridge).point,f.surveyStations.gallery);
 progress.gallery=true;assert.deepEqual(riftSurveyObjective(f,progress,f.surveyStations.gallery).point,f.surveyWaypoints.bridge);assert.deepEqual(riftSurveyObjective(f,progress,f.surveyWaypoints.bridge).point,f.surveyWaypoints.archiveRampBottom);assert.deepEqual(riftSurveyObjective(f,progress,f.surveyWaypoints.archiveRampBottom).point,f.pumpPanel);
});
