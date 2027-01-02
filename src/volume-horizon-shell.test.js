import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlanetVolume} from '../shared/simulation/planet-volume.js';
import {makePlanetCamera,planetTangentBasis} from '../shared/simulation/planet-camera.js';
import {safeVolumeExteriorCamera} from './volume-interior-camera.js';
import {localVolumeChunkIds,volumeCameraGroundChunkIds} from './planet-volume-renderer.js';
test('the real owner seed at grazing pitch requires surface chunks beyond the actor-only neighbourhood',()=>{
 const world=createPlanetVolume(117167442),p=[0,0,3071],frame=planetTangentBasis(p),base=makePlanetCamera(p,frame,{yaw:.95758,pitch:.087266,distance:580,perspective:.16}),camera=safeVolumeExteriorCamera(world,base,p,1.324815),local=new Set(localVolumeChunkIds(p)),ids=volumeCameraGroundChunkIds(world,camera);
 assert.ok(ids.includes('-2:-2:11')&&ids.filter(x=>!local.has(x)).length>=5);
 assert.ok(ids.length<=20&&new Set(ids).size===ids.length);
 assert.deepEqual(volumeCameraGroundChunkIds(world,{...camera,interior:true}),[]);
 assert.deepEqual(volumeCameraGroundChunkIds(world,{...camera,pitch:.8}),[]);
});
