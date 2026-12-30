import {test} from 'node:test';
import assert from 'node:assert/strict';
import {surfaceMaterialPlan,surfaceMaterialBytes,compareSurfacePixels} from './surface-material-bake.js';
import {createSurfaceMaterialPrep} from './surface-material-prep.js';
import {surfaceChunks} from './surface-chunks.js';
import {withYaw,BASE_YAW} from './projection.js';
const terrain={seed:10000,width:65536,height:65536};
test('surface material plan preserves flat texture origin with exact chunk bounds independent of orbit',()=>{
 const chunk=surfaceChunks(terrain.width,terrain.height).find(c=>c.x>42000&&c.y>32000);
 const baseline=withYaw(BASE_YAW,()=>surfaceMaterialPlan(terrain.seed,terrain.width,terrain.height,chunk));
 for(const yaw of [BASE_YAW+90,BASE_YAW+180,BASE_YAW+270])assert.deepEqual(withYaw(yaw,()=>surfaceMaterialPlan(terrain.seed,terrain.width,terrain.height,chunk)),baseline);
 assert.ok(baseline.width>0&&baseline.height>0&&surfaceMaterialBytes(baseline)<12e6);
 assert.ok(Math.abs(baseline.ox)>1000||Math.abs(baseline.oy)>1000,'real world contact origin retained');
 assert.deepEqual(compareSurfacePixels(Uint8Array.of(1,2),Uint8Array.of(1,3)),{equal:false,different:1,maxDelta:1});
});
test('surface prewarm has a bounded ready cache, skips stale tiles and uses only matching raw pixel data',()=>{
 const chunks=surfaceChunks(terrain.width,terrain.height).filter(c=>c.x>40000&&c.y>30000).slice(0,4);let fake,posted=[];
 const prep=createSurfaceMaterialPrep(terrain,{makeWorker:()=>fake={postMessage:r=>posted.push(r),terminate(){this.terminated=true;}},capacity:24*1024*1024,maxTiles:2});
 const send=()=>{const r=posted.at(-1),plan=surfaceMaterialPlan(terrain.seed,terrain.width,terrain.height,r.chunk);fake.onmessage({data:{token:r.token,key:plan.key,plan,pixels:new Uint8ClampedArray(surfaceMaterialBytes(plan)),workerMs:120}});};
 prep.update(chunks.slice(0,3));assert.equal(posted.length,1);send();assert.equal(prep.readyCount,1);assert.equal(posted.length,2);send();assert.equal(prep.readyCount,2);assert.equal(posted.length,2);
 const used=prep.take(chunks[0]);assert.ok(used?.pixels?.length>0);assert.equal(prep.metrics.used,1);assert.equal(posted.length,3);
 prep.update([chunks[3]]);assert.equal(prep.readyCount,0);send();assert.equal(prep.metrics.discarded,2);assert.equal(posted.length,4);send();
 assert.equal(prep.readyCount,1);assert.ok(prep.take(chunks[3]));assert.ok(prep.metrics.maxReadyBytes<=24*1024*1024);
 prep.dispose();assert.equal(fake.terminated,true);assert.equal(prep.readyBytes,0);
});
