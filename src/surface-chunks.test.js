import {test} from 'node:test';import assert from 'node:assert/strict';
import {surfaceChunks,chunksToPrepare,groundViewRadius} from './surface-chunks.js';
test('expanded surface uses bounded exact coverage; the extra outer tiles load only near explorers',()=>{
 const chunks=surfaceChunks(5120,4480);assert.equal(chunks.length,9);assert.equal(chunks.reduce((n,c)=>n+c.w*c.h,0),5120*4480);assert.ok(chunks.every(c=>c.w<=2240&&c.h<=1920));
 const radius=groundViewRadius(1280,800,1),base={x:1120,y:1010},initial=chunksToPrepare(chunks,new Set(),base,radius,true);assert.equal(initial.length,4);assert.ok(initial.every(c=>!c.outer));
 const loaded=new Set(initial.map(c=>c.id)),far={x:4650,y:3700};const pending=chunksToPrepare(chunks,loaded,far,radius);assert.ok(pending.some(c=>c.outer&&c.distance===0));
 const local=chunksToPrepare(chunks,loaded,base,radius);assert.equal(local.length,0);
});
test('larger terrain keeps the old tiles exact and retires only distant chunks beyond a hysteresis margin',async()=>{
 const {chunksToRetire}=await import('./surface-chunks.js'),old=surfaceChunks(5120,4480),all=surfaceChunks(16384,16384);
 assert.equal(all.reduce((n,c)=>n+c.w*c.h,0),16384**2);
 for(const c of old){const t=all.find(p=>p.id===c.id);assert.deepEqual(t,c);}
 assert.ok(all.filter(c=>c.far).every(c=>c.w<=2240&&c.h<=1920));
 const position={x:14800,y:12000},radius=groundViewRadius(1280,800,1),loaded=new Set(all.map(c=>c.id)),retire=chunksToRetire(all,loaded,position,radius);
 assert.ok(retire.length>0&&retire.every(c=>c.outer));assert.ok(!retire.some(c=>c.x<=position.x&&position.x<=c.x+c.w&&c.y<=position.y&&position.y<=c.y+c.h));
 assert.ok(retire.every(c=>!chunksToPrepare(all,new Set(),position,radius).some(t=>t.id===c.id)));
});
