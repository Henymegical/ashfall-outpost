import test from 'node:test';
import assert from 'node:assert/strict';
import {createVolumeTerrainUploadBudget,nextVolumeTerrainReady,volumeMeshUploadBytes,VOLUME_TERRAIN_FRAME_UPLOAD_BYTES} from './volume-terrain-upload-budget.js';
import {createPlanetVolume} from '../shared/simulation/planet-volume.js';
import {meshVolumeChunk} from '../shared/simulation/planet-volume-mesh.js';
import {volumePreviewWarmIds,localVolumeChunkIds} from './planet-volume-renderer.js';
import {readyVolumeBackdropCut} from './volume-lod-seam.js';
const fake=n=>({positions:new Uint8Array(n),normals:new Uint8Array(0),colors:new Uint8Array(0)});
test('one full and one bounded preview, but a large first chunk never starves',()=>{
 let time=0;const b=createVolumeTerrainUploadBudget(()=>time),m=fake(400000),small=fake(10000);assert.ok(b.permits('full',m));b.record('full',m);
 assert.ok(!b.permits('full',small));assert.ok(!b.permits('preview',m));assert.ok(b.permits('preview',small));time=2;assert.ok(!b.permits('preview',small));
 const c=createVolumeTerrainUploadBudget(()=>time),huge=fake(VOLUME_TERRAIN_FRAME_UPLOAD_BYTES+1);assert.ok(c.permits('full',huge));c.record('full',huge);assert.ok(!c.permits('preview',small));
});
test('ready actor cell wins; stale out-of-view worker packets never install',()=>{
 const r=new Map([['old',1],['near',2],['actor',3]]),d=new Set(['actor','near']);assert.deepEqual(nextVolumeTerrainReady(r,d,'actor'),['actor',3]);r.delete('actor');assert.deepEqual(nextVolumeTerrainReady(r,d,'actor'),['near',2]);r.delete('near');assert.equal(nextVolumeTerrainReady(r,d,'actor'),null);
});
test('real seed horizon preparation drains across frames; coarse backing stays closed until full cells arrive',()=>{
 const world=createPlanetVolume(1313),p=[-327,208,2974],ids=volumePreviewWarmIds(world,p,24),fullIds=localVolumeChunkIds(p),pending=ids.map(id=>[id,meshVolumeChunk(world,id,{preview:true})]);assert.ok(pending.length>=16);
 const complete=new Set(),preview=new Set();let frames=0,bytesPeak=0;const total=pending.reduce((n,[,m])=>n+volumeMeshUploadBytes(m),0);assert.ok(total>0);
 while(pending.length){const b=createVolumeTerrainUploadBudget(()=>0),[id,m]=pending[0];assert.ok(b.permits('preview',m));pending.shift();b.record('preview',m);preview.add(id);frames++;assert.equal(b.metrics.count,1);bytesPeak=Math.max(bytesPeak,b.metrics.bytes);assert.equal(readyVolumeBackdropCut(p,id=>complete.has(id)),0);}
 assert.ok(frames>=16&&bytesPeak<total);for(const id of fullIds)complete.add(id);assert.equal(readyVolumeBackdropCut(p,id=>complete.has(id)),230);assert.equal(preview.size,ids.length);
 console.log('TERRAIN_UPLOAD_BURST',JSON.stringify({seed:1313,meshes:ids.length,legacyBytes:total,budgetedPeak:bytesPeak,frames}));
});
