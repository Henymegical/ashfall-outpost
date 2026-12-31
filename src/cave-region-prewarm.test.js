import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {surveyCave} from '../shared/simulation/cave-layout.js';
import {surveyPassage} from '../shared/simulation/passage.js';
import {caveExcavationMap} from './cave-excavation-visual.js';
import {caveMaterialPlan,bakeCaveMaterialData} from './cave-visual.js';
import {caveRegionKey,stashPreparedCaveRegion,takePreparedCaveRegion,preparedCaveRegionStatus} from './cave-region-cache.js';
import {withYaw} from './projection.js';
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
test('the full neighbouring region bake is exactly reproducible, bounded, and consumed only by the matching geometry and yaw',()=>{
 withYaw(60,()=>{
  const l=surveyPassage(10000,1),map=l.grid,plan=caveMaterialPlan(l,map,64),a=bakeCaveMaterialData(l,map,64,plan),b=bakeCaveMaterialData(l,map,64,caveMaterialPlan(l,map,64));
  assert.deepEqual(a.plan,b.plan);assert.equal(digest(a.basePixels),digest(b.basePixels));assert.equal(digest(a.finePixels),digest(b.finePixels));
  assert.ok(a.basePixels.byteLength+a.finePixels.byteLength<64*1024*1024);
  const key=caveRegionKey(l,map,60);assert.ok(stashPreparedCaveRegion({key,result:a,workerMs:123}));
  assert.equal(preparedCaveRegionStatus().key,key);
  assert.equal(takePreparedCaveRegion(l,map,{...plan,yaw:150}),null);assert.equal(preparedCaveRegionStatus().key,key);
  const used=takePreparedCaveRegion(l,map,plan);assert.ok(used);assert.equal(used.workerMs,123);assert.equal(digest(used.finePixels),digest(b.finePixels));assert.equal(preparedCaveRegionStatus().bytes,0);
 });
});
test('a change to the actual excavated mask invalidates a prepared deep cave, without consuming a different region',()=>{
 withYaw(-30,()=>{
  const l=surveyCave(4,10000),map=caveExcavationMap(l),plan=caveMaterialPlan(l,map,64),key=caveRegionKey(l,map,-30),data={plan,basePixels:new Uint8ClampedArray(plan.bw*plan.bh*4),finePixels:new Uint8ClampedArray(plan.w*plan.h*4)};
  assert.ok(stashPreparedCaveRegion({key,result:data,workerMs:1}));
  l.dug.add(l.annexes[0].gateId);
  const changed=caveExcavationMap(l),next=caveMaterialPlan(l,changed,64);
  assert.notEqual(caveRegionKey(l,changed,-30),key);assert.equal(takePreparedCaveRegion(l,changed,next),null);
  assert.equal(preparedCaveRegionStatus().key,key);assert.ok(takePreparedCaveRegion(l,map,plan));
 });
});

test('physically aligned passage cannot consume a bake of its unaligned relief',async()=>{
 const {createTerrain}=await import('../shared/simulation/terrain.js'),{undergroundFrame}=await import('../shared/simulation/underground-topology.js');
 const t=createTerrain(7),raw=surveyPassage(7,1),aligned=undergroundFrame(t,'passage',1).layout;
 withYaw(-30,()=>{
  const plan=caveMaterialPlan(raw,raw.grid,64),key=caveRegionKey(raw,raw.grid,-30);
  const data={plan,basePixels:new Uint8ClampedArray(plan.bw*plan.bh*4),finePixels:new Uint8ClampedArray(plan.w*plan.h*4)};
  assert.notEqual(caveRegionKey(aligned,aligned.grid,-30),key);
  assert.ok(stashPreparedCaveRegion({key,result:data,workerMs:1}));
  assert.equal(takePreparedCaveRegion(aligned,aligned.grid,caveMaterialPlan(aligned,aligned.grid,64)),null);
  assert.ok(takePreparedCaveRegion(raw,raw.grid,plan));
 });
});
