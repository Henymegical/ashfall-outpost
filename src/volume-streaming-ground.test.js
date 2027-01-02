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
test('conservative air skip preserves the exact streaming grid for distant, edited and grazing cameras',async()=>{
 const {sampleVolumeDensity,applyVolumeEdits,excavateVolume,vnorm,vscale,planetSurfaceRadius}=await import('../shared/simulation/planet-volume.js');
 const exact=(world,p)=>sampleVolumeDensity(world,p);let cells=0;
 for(const seed of [512,117167442,1313]){
  const world=createPlanetVolume(seed),n=vnorm([-.11,.07,1]),r=planetSurfaceRadius(world,n),anchor=vscale(n,r);
  excavateVolume(world,vscale(n,r-12),42);applyVolumeEdits(world,[[vscale(n,r+190).map(x=>Math.round(x/16)).join(':'),512,99999]]);
  for(let i=0;i<30;i++){const c=makePlanetCamera(anchor,planetTangentBasis(anchor),{yaw:i*.27,pitch:.055+(i%10)*.043,distance:[180,580,1050][i%3],perspective:[.16,.5,1][i%3],zoom:[.8,1.8,6][i%3],width:1920,height:1080});const ids=volumeCameraGroundChunkIds(world,c);assert.deepEqual(ids,volumeCameraGroundChunkIds(world,c,exact));cells+=ids.length;}
 }
 assert.ok(cells>100);
});
import {volumeCameraCaveChunkIds,volumeCaveScanRelevant} from './volume-streaming-ground.js';
import {volumeCaveStreamingPlan,localVolumeChunkIds} from './planet-volume-renderer.js';
import {volumeChunkKey,vnorm,vscale,vadd,volumeDepth} from '../shared/simulation/planet-volume.js';
import {raycastVolume} from '../shared/simulation/planet-volume-mesh.js';
import {createVolumePlayer,volumeCanOccupy} from '../shared/simulation/planet-volume-player.js';
import {makeVolumePhysicalDollyCamera} from './volume-physical-dolly-camera.js';
test('physical cave scan reserves real chamber and eye before distant surface, invalidates a stale orbit',()=>{
 let checked=0;
 for(const seed of [7,512,2027]){
  const world=createPlanetVolume(seed);
  for(const q of world.mouth.branches.find(b=>b.id==='deep').path){
   const n=vnorm(q),hit=raycastVolume(world,vadd(q,vscale(n,10)),vscale(n,-1),140);if(!hit)continue;const pos=vadd(hit.point,vscale(n,1.2));if(!volumeCanOccupy(world,pos)||volumeDepth(world,pos)<150)continue;
   const actor=createVolumePlayer(world,{position:pos});
   for(const yaw of [0,.9,2,3.8,5]){
    const c=makeVolumePhysicalDollyCamera(world,actor,{}, {yaw,pitch:.6,distance:230,width:960,height:540,pixelsPerUnit:.66}),ids=volumeCameraCaveChunkIds(world,c),plan=volumeCaveStreamingPlan(actor.position,c,ids);
    assert.ok(ids.length&&ids.length<=24);assert.equal(ids[0],volumeChunkKey(c.eye));assert.equal(plan[0],volumeChunkKey(actor.position));assert.ok(plan.length<=64);
    assert.ok(ids.every(id=>plan.includes(id))&&localVolumeChunkIds(actor.position).every(id=>plan.includes(id)));
    assert.deepEqual(volumeCameraGroundChunkIds(world,c),[]);assert.ok(volumeCaveScanRelevant(c,c));assert.equal(volumeCaveScanRelevant(c,{...c,view:c.view.map(x=>-x)}),false);assert.equal(volumeCaveScanRelevant(c,{...c,interior:false}),false);
    checked++;
   }
  }
 }
 assert.ok(checked>=30);
});
