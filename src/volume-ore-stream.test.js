import test from 'node:test';import assert from 'node:assert/strict';
import {createPlanetVolume,excavateVolume,serializePlanetVolume,vlength,vnorm,vscale} from '../shared/simulation/planet-volume.js';
import {createVolumeStarterDeposits} from '../shared/simulation/volume-surface.js';
import {volumeUnitCenter} from '../shared/simulation/volume-grid.js';
import {createVolumeTerrainSyncPublisher} from './volume-terrain-sync.js';
import {volumeOreGeometry} from './volume-ore-geometry.js';
import {attachVolumeOreStream,volumeOreReserveBucket} from './volume-ore-stream.js';
test('actual ore worker retains terrain mirror and stale geometry never replaces the latest ground; reset takes a full packet',async()=>{
 const world=createPlanetVolume(117167442),pub=createVolumeTerrainSyncPublisher(world),source=createVolumeStarterDeposits(world)[0],p={...source,view:{scene:true,visible:true,alpha:1},volumeLastPoint:volumeUnitCenter(world,source,{accurate:true}),volumeGroundRevision:1};
 let epoch=0,worker,reply,shutdown;const state={world,worldEditRevision:0,natureViews:new Set([p]),natureRetiring:new Map(),actor:{position:p.volumeLastPoint},renderer:{terrainPacket(from){return {epoch,...pub.payload(from)}}}};
 const scene={events:{once(_event,fn){shutdown=fn;}}};const previousWorker=globalThis.Worker,previousSelf=globalThis.self;
 try{globalThis.self={postMessage(data){reply=data;}};await import('./volume-ore-worker.js');const handle=self.onmessage;globalThis.Worker=class{constructor(){worker=this;this.requests=[];}postMessage(data){this.requests.push(structuredClone(data));}terminate(){this.closed=true;}};
  attachVolumeOreStream(scene,state);assert.deepEqual(state.collectVolumeOre(),[]);const first=worker.requests[0];assert.ok(first.raw);
  handle({data:first});assert.ok(!reply.error);
  const cut=excavateVolume(world,vscale(vnorm(p.volumeLastPoint),vlength(p.volumeLastPoint)-10),38);assert.ok(cut.changed);pub.note(++epoch,cut.dirty);state.worldEditRevision++;p.volumeGroundRevision++;p.volumeLastPoint=volumeUnitCenter(world,p,{accurate:true});
  worker.onmessage({data:reply});assert.deepEqual(state.collectVolumeOre(),[]);assert.equal(state.oreMetrics.cached,0);const second=worker.requests[1];assert.equal(second.patch.from,0);assert.ok(!second.raw);
  handle({data:second});assert.ok(!reply.error);const expected=volumeOreGeometry(createPlanetVolume(world.seed,serializePlanetVolume(world)),{...source,reserve:volumeOreReserveBucket(source.reserve)});assert.deepEqual(reply.results[0].geometry.vertices,expected.vertices);worker.onmessage({data:reply});assert.deepEqual(state.collectVolumeOre()[0].vertices,expected.vertices);
  p.reserve=1;state.collectVolumeOre();const third=worker.requests[2];assert.ok(!third.patch&&!third.raw);handle({data:third});worker.onmessage({data:reply});
  world.edits.clear();world.editChunks.clear();world.mined.clear();world.filled.clear();world.nodeVersions.clear();world.editSequence=0;world.revisions.clear();world.chunks.clear();world.baseNodes.clear();pub.note(++epoch,[],{reset:true});state.worldEditRevision++;p.volumeGroundRevision++;assert.deepEqual(state.collectVolumeOre(),[]);const fourth=worker.requests[3];assert.ok(fourth.raw&&fourth.raw.edits.length===0);handle({data:fourth});assert.ok(!reply.error);assert.deepEqual(reply.results[0].geometry.vertices,volumeOreGeometry(createPlanetVolume(world.seed),{...source,reserve:8}).vertices);worker.onmessage({data:reply});assert.equal(state.collectVolumeOre().length,1);shutdown();assert.ok(worker.closed);
 }finally{globalThis.Worker=previousWorker;globalThis.self=previousSelf;}
});
