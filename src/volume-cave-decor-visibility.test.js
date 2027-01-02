import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlanetVolume,vnorm,vlength,vsub} from '../shared/simulation/planet-volume.js';
import {createVolumePlayer} from '../shared/simulation/planet-volume-player.js';
import {makeVolumeInteriorCamera,createInteriorCameraRig,stabilizeVolumeCameraScale,safeVolumeInteriorLens} from './volume-interior-camera.js';
import {volumeCaveDecorCandidates} from './volume-cave-decor.js';
import {caveDecorPhysicalVisible,createCaveDecorVisibility} from './volume-cave-decor-visibility.js';
test('real hidden mushrooms and fans behind separate cave walls are rejected even when their billboard contact would overlap the wall',()=>{
 const world=createPlanetVolume(117167442),p=[578.5686358361851,209.71534359738536,2886.8747481405444],actor=createVolumePlayer(world,{position:p}),list=volumeCaveDecorCandidates(world,p);
 function camera(yaw){const c=makeVolumeInteriorCamera(world,actor,createInteriorCameraRig(),{yaw,pitch:.7,distance:120,avoidTight:true});return safeVolumeInteriorLens(world,stabilizeVolumeCameraScale(c,p,1.324815),p,1.324815);}
 const c=camera(4.974188368183839),hidden=list.find(d=>d.id==='mouth:0:arch:5:2');assert.ok(hidden&&hidden.type==='fan');assert.equal(caveDecorPhysicalVisible(world,c,hidden),false);
 const clear=list.filter(d=>vlength(vsub(p,d.point))<190&&caveDecorPhysicalVisible(world,c,d));assert.ok(clear.length>0);
 const cache=createCaveDecorVisibility(world,{maxChecks:2});cache.begin(c,0,0);assert.equal(cache.visible(hidden),false);assert.equal(cache.visible(clear[0]),true);assert.equal(cache.metrics.sampled,2);
 cache.begin(c,0,40);assert.equal(cache.visible(hidden),false);assert.equal(cache.visible(clear[0]),true);assert.equal(cache.metrics.sampled,0,'stationary camera reuses its limited ray budget');
});
