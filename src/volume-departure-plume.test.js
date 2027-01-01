import test from 'node:test';import assert from 'node:assert/strict';import {packVolumeDeparturePlume,mergeVolumeDeparturePlume,VOLUME_DEPARTURE_PLUME_LIMIT} from './volume-departure-plume.js';import {VOLUME_PARTICLE_LIMIT,VOLUME_PARTICLE_STRIDE,PARTICLE_SOURCE,PARTICLE_KIND} from './volume-particle-pool.js';
const frame={up:[0,0,1],right:[1,0,0],forward:[0,1,0]};
test('launch decoration is bounded, deterministic by authority time, attached to visible model and above ground',()=>{
 const target=new Float32Array(48*12),q={ground:[0,0,3072],craft:[0,0,3148],frame,elapsed:4000,active:true};
 assert.equal(packVolumeDeparturePlume({...q,active:false},target),0);const n=packVolumeDeparturePlume(q,target);assert.equal(n,VOLUME_DEPARTURE_PLUME_LIMIT);assert.ok(n<=48);
 const other=new Float32Array(48*12);assert.equal(packVolumeDeparturePlume(q,other),n);assert.deepEqual(target,other);
 for(let i=0;i<n;i++){assert.ok(target[i*12+2]>=q.ground[2]);assert.ok(target[i*12+2]<=q.craft[2]);assert.ok(target[i*12+6]<=35);assert.ok(target[i*12+7]<=1);}
 assert.ok(Array.from({length:n},(_,i)=>target[i*12+8]).includes(PARTICLE_KIND.smoke));
});
test('launch plume merges into the existing single bounded GPU buffer with source IDs',()=>{
 const base={count:VOLUME_PARTICLE_LIMIT,caveCount:0,surfaceCount:VOLUME_PARTICLE_LIMIT,data:new Float32Array(VOLUME_PARTICLE_LIMIT*12),sourceIds:new Uint8Array(VOLUME_PARTICLE_LIMIT)},buf=new Float32Array(VOLUME_PARTICLE_LIMIT*12),ids=new Uint8Array(VOLUME_PARTICLE_LIMIT),plume={ground:[0,0,3072],craft:[0,0,3148],frame,elapsed:4000,active:true};
 const batch=mergeVolumeDeparturePlume(base,plume,buf,ids);assert.ok(batch.count<=VOLUME_PARTICLE_LIMIT);assert.equal(batch.plumeCount,48);assert.equal(batch.data.byteLength,batch.count*48);assert.ok([...batch.sourceIds.slice(-48)].every(id=>id===PARTICLE_SOURCE.departure));
 assert.equal(mergeVolumeDeparturePlume(base,{...plume,active:false},buf,ids),base);
});
