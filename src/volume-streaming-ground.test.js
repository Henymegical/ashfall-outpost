import test from 'node:test';
import assert from 'node:assert/strict';
import {volumeCameraGroundChunkIds,volumeGroundScanRelevant} from './volume-streaming-ground.js';
import {createPlanetVolume} from '../shared/simulation/planet-volume.js';
import {makePlanetCamera,planetTangentBasis} from '../shared/simulation/planet-camera.js';
const p=[0,0,3071],frame=planetTangentBasis(p),camera=(yaw,pitch=.12)=>makePlanetCamera(p,frame,{yaw,pitch,distance:580,perspective:.16});
test('ground worker results match the captured optics, including yaw, pitch and resize',()=>{
 const a=camera(.1);assert.ok(volumeGroundScanRelevant(a,a));assert.ok(volumeGroundScanRelevant(a,camera(.12)));
 for(const b of [camera(1.3),camera(.1,1.3),{...a,width:a.width+100},{...a,height:a.height+100},{...a,perspective:.8},{...a,eye:a.eye.map((v,i)=>v+(i===0?200:0))},{...a,interior:true}])assert.equal(volumeGroundScanRelevant(a,b),false);
});
test('delayed physical rays during mixed orbit are rejected, but final stable horizon uses exact current cells',()=>{
 const world=createPlanetVolume(1313),angles=Array.from({length:24},(_,i)=>camera(i*.38,i%2?1.40:.12)),old=[];
 let obsolete=0,oldCells=0;
 for(let i=0;i<angles.length-2;i+=2){const captured=angles[i],current=angles[i+2],ids=volumeCameraGroundChunkIds(world,captured);oldCells+=ids.length;old.push(ids);if(!volumeGroundScanRelevant(captured,current))obsolete++;}
 assert.ok(oldCells>0);assert.equal(obsolete,11);
 const settled=camera(2.2),actual=volumeCameraGroundChunkIds(world,settled);assert.ok(actual.length>0);assert.ok(volumeGroundScanRelevant(settled,settled));assert.deepEqual(volumeCameraGroundChunkIds(world,settled),actual);
 console.log('STALE_CAMERA_SCAN',JSON.stringify({seed:1313,discarded:obsolete,obsoleteChunkReferences:oldCells,settled:actual.length}));
});
