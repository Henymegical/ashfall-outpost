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

import {createRiftWaterMeshCache} from './volume-rift-visual.js';
import {volumeChunkKey} from '../shared/simulation/planet-volume.js';
test('physical Rift water remains available without cutaway or notebook and follows loaded terrain revision, not camera yaw',()=>{
 const w=createPlanetVolume(7,{profile:RIFT_PROFILE}),f=w.riftFacility,s=surveyRiftBasins(f,p=>sampleVolumeDensity(w,p)),r={levels:{archive:-115+f.offset,gallery:-169+f.offset}},loaded=new Set();
 const renderer={geometryRevision:1,aperture:null,isSectionVisible:p=>loaded.has(volumeChunkKey(p))},cache=createRiftWaterMeshCache(f,s),c={interior:true,cutaway:0,notebook:false,view:[0,0,-1]};
 assert.deepEqual(cache(r,c,renderer),[],'no loaded physical terrain, no water');
 for(const col of s.columns.get('archive'))loaded.add(volumeChunkKey(f.point(col.x+col.w/2,col.y+col.h/2,r.levels.archive)));renderer.geometryRevision++;
 const first=cache(r,c,renderer);assert.ok(first.length>0&&first[0].vertices.length>0,'normal physical cave view shows water without a section');
 const turned=cache(r,{...c,view:[1,0,0]},renderer);assert.equal(first[0],turned[0],'physical rotation reuses exact water geometry');
 const next=cache({...r,levels:{...r.levels,archive:r.levels.archive-2}},c,renderer);assert.ok(next.length>0);assert.notEqual(first[0],next[0]);
 assert.deepEqual(cache(r,{...c,interior:false,cutaway:.9},renderer),[],'diagnostic cut still requires its prepared mask');
 loaded.clear();renderer.geometryRevision++;assert.deepEqual(cache(r,c,renderer),[],'retired physical chunk removes water geometry');
});

import {createVolumeOreRenderer} from './volume-ore-renderer.js';
test('unchanged prepared water packet is submitted once, then camera turns redraw without reupload',()=>{
 const w=createPlanetVolume(7,{profile:RIFT_PROFILE}),f=w.riftFacility,s=surveyRiftBasins(f,p=>sampleVolumeDensity(w,p)),columns=s.columns.get('archive');
 const m=riftWaterMesh(f,columns,-115+f.offset),n=riftWaterMesh(f,columns,-117+f.offset);let uploads=0,draws=0;
 const gl=new Proxy({getProgramParameter:()=>true,getShaderParameter:()=>true,getUniformLocation:()=>0,getAttribLocation:()=>0,bufferData:()=>uploads++,drawArrays:()=>draws++},{get:(target,k)=>k in target?target[k]:()=>({})});
 const renderer=createVolumeOreRenderer(gl,w),c={eye:[0,0,3200],view:[0,0,-1],right:[1,0,0],up:[0,1,0],width:1280,height:800,scale:500,near:1,far:680,distance:250,perspective:1};
 renderer.render(c,[0,0,3072],[m],null,null,false,true);assert.equal(renderer.metrics.uploads,1);
 renderer.render({...c,view:[.1,0,-.99]},[0,0,3072],[m],null,null,false,true);assert.equal(renderer.metrics.uploads,0);assert.equal(uploads,1);assert.equal(draws,2);
 renderer.render(c,[0,0,3072],[n],null,null,false,true);assert.equal(uploads,2);assert.equal(draws,3);
 renderer.render(c,[0,0,3072],[n],null,null,true,false);renderer.render(c,[0,0,3072],[n],null,null,true,false);assert.equal(uploads,4,'ordinary dynamic geometry still uploads');
});

test('optional lower gallery guide uses the alternate entrance instead of directing across the reflooded archive',()=>{
 const w=createPlanetVolume(2445590304,{profile:RIFT_PROFILE}),f=w.riftFacility,progress={pumpUsed:true,archiveCleared:true,archive:true,gallery:true,complete:true},extension={started:true,cleared:true,sample:false,route:{unsafe:false}};
 assert.deepEqual(riftSurveyObjective(f,progress,f.pumpPanel,extension).point,f.archiveEntry);
 assert.deepEqual(riftSurveyObjective(f,progress,f.point(-600,240,0),extension).point,f.galleryEntry);
 assert.deepEqual(riftSurveyObjective(f,progress,f.galleryEntry,extension).point,f.surveyStations['gallery-lower']);
 extension.sample=true;assert.deepEqual(riftSurveyObjective(f,progress,f.surveyStations['gallery-lower'],extension).point,f.galleryEntry);
 assert.deepEqual(riftSurveyObjective(f,progress,f.point(-600,240,0),extension).point,f.archiveEntry);
 assert.deepEqual(riftSurveyObjective(f,progress,f.archiveEntry,extension).point,f.pumpPanel);
 extension.complete=true;assert.deepEqual(riftSurveyObjective(f,progress,f.pumpPanel,extension).point,f.archiveEntry);
});
