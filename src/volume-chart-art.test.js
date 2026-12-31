import {test} from 'node:test';import assert from 'node:assert/strict';
import {makePlanetCamera,planetTangentBasis,projectPlanetPoint} from '../shared/simulation/planet-camera.js';
import {createPlanetVolume} from '../shared/simulation/planet-volume.js';
import {VOLUME_GRID_SPAWN,physicalVolumeGridGround} from '../shared/simulation/volume-grid.js';
import {volumeChartArtYaw,volumeGroundFootprint,projectVolumeFootprint,volumeChartScale} from './volume-chart-art.js';
import {basis} from './projection.js';
test('at the starter pole projected model axes align with actual chart directions for all camera yaws',()=>{
 const w=createPlanetVolume(7),p={...VOLUME_GRID_SPAWN,w:32,h:32},center=physicalVolumeGridGround(w,p.x,p.y),q=physicalVolumeGridGround(w,p.x+16,p.y);
 for(const angle of [-30,60,150,240]){const cam=makePlanetCamera(center,planetTangentBasis(center),{yaw:angle*Math.PI/180,pitch:Math.PI/4,distance:580,perspective:.16});const art=basis(volumeChartArtYaw(cam,'pz')),a=projectPlanetPoint(cam,center),b=projectPlanetPoint(cam,q),dx=b.x-a.x,dy=b.y-a.y;assert.ok(dx*art.c+dy*art.s*art.tilt>0);assert.ok(Math.abs(dx*art.s*art.tilt-dy*art.c)<.1);}
 assert.ok(Math.abs(volumeChartScale(w,p)-1)<.03);const cam=makePlanetCamera(center,planetTangentBasis(center));assert.equal(projectVolumeFootprint(cam,volumeGroundFootprint(w,p)).length,4);
});
