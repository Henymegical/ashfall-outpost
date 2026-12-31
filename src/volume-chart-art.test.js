import {test} from 'node:test';import assert from 'node:assert/strict';
import {makePlanetCamera,planetTangentBasis,projectPlanetPoint} from '../shared/simulation/planet-camera.js';
import {createPlanetVolume} from '../shared/simulation/planet-volume.js';
import {VOLUME_GRID_SPAWN,physicalVolumeGridGround} from '../shared/simulation/volume-grid.js';
import {volumeChartArtYaw,volumeGroundFootprint,projectVolumeFootprint,volumeChartScale,volumeChartAxes,volumeChartPose,volumeArtGroup} from './volume-chart-art.js';
import {basis} from './projection.js';
test('at the starter pole projected model axes align with actual chart directions for all camera yaws',()=>{
 const w=createPlanetVolume(7),p={...VOLUME_GRID_SPAWN,w:32,h:32},center=physicalVolumeGridGround(w,p.x,p.y),q=physicalVolumeGridGround(w,p.x+16,p.y);
 for(const angle of [-30,60,150,240]){const cam=makePlanetCamera(center,planetTangentBasis(center),{yaw:angle*Math.PI/180,pitch:Math.PI/4,distance:580,perspective:.16});const art=basis(volumeChartArtYaw(cam,'pz')),a=projectPlanetPoint(cam,center),b=projectPlanetPoint(cam,q),dx=b.x-a.x,dy=b.y-a.y;assert.ok(dx*art.c+dy*art.s*art.tilt>0);assert.ok(Math.abs(dx*art.s*art.tilt-dy*art.c)<.1);}
 assert.ok(Math.abs(volumeChartScale(w,p)-1)<.03);const cam=makePlanetCamera(center,planetTangentBasis(center));assert.equal(projectVolumeFootprint(cam,volumeGroundFootprint(w,p)).length,4);
});

test('same building has a different local elevation and lean when viewed from different positions on the physical planet',()=>{
 const w=createPlanetVolume(7),p={...VOLUME_GRID_SPAWN,w:64,h:64},center=physicalVolumeGridGround(w,p.x+32,p.y+32),axes=volumeChartAxes(w,p,center);
 const frames=[[p.x,p.y],[p.x+450,p.y+90],[p.x-120,p.y+550]].map(([x,y])=>{const target=physicalVolumeGridGround(w,x,y),camera=makePlanetCamera(target,planetTangentBasis(target),{yaw:-Math.PI/6,pitch:Math.PI/4,distance:580,perspective:.16});return volumeChartPose(camera,center,axes,volumeChartArtYaw(camera,'pz'));});
 assert.ok(new Set(frames.map(p=>p.pitch)).size>=2,'pitch changes');assert.ok(new Set(frames.map(p=>Math.round(p.roll*100))).size>=2,'screen lean changes');
 assert.ok(frames.every(p=>Number.isFinite(p.yaw)&&Number.isFinite(p.roll)&&p.pitch>=8&&p.pitch<=82));
});

test('moving the camera does not switch a model to another discrete angle texture',()=>{const p={kind:'drill',x:3008,y:3008,w:64,h:64};assert.equal(volumeArtGroup(p).variant,volumeArtGroup({...p,dir:3}).variant);assert.equal(volumeArtGroup(p).size,256);assert.equal(volumeArtGroup({...p,kind:'belt'}).size,128);});
