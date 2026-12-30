import {test} from 'node:test';import assert from 'node:assert/strict';
import {surfaceChunks,chunksToPrepare,groundViewRadius,chunkDistance,chunksToRetire} from './surface-chunks.js';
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
test('indexed 65k tile selection and retirement exactly match a full world scan across arbitrary camera footprints',()=>{
 const chunks=surfaceChunks(65536,65536),rand=(()=>{let n=1947;return ()=>((n=Math.imul(n,1664525)+1013904223>>>0)/4294967296);})();
 for(let i=0;i<800;i++){
  const position={x:rand()*65536,y:rand()*65536},radius=300+rand()*3800,initial=i%4===0,loaded=new Set();
  for(let n=0;n<40;n++)loaded.add(chunks[Math.floor(rand()*chunks.length)].id);
  const old=chunks.filter(c=>!loaded.has(c.id)).map(c=>({...c,distance:chunkDistance(c,position)})).filter(c=>initial?(!c.outer||c.distance<=radius):c.distance<=radius+620).sort((a,b)=>a.distance-b.distance);
  const retired=chunks.filter(c=>c.outer&&loaded.has(c.id)&&chunkDistance(c,position)>radius+1480);
  assert.deepEqual(chunksToPrepare(chunks,loaded,position,radius,initial),old);assert.deepEqual(chunksToRetire(chunks,loaded,position,radius),retired);
 }
});
