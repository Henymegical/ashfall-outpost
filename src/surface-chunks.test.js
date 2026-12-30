import {test} from 'node:test';import assert from 'node:assert/strict';
import {surfaceChunks,chunksToPrepare,groundViewRadius} from './surface-chunks.js';
test('expanded surface uses bounded exact coverage; the extra outer tiles load only near explorers',()=>{
 const chunks=surfaceChunks(5120,4480);assert.equal(chunks.length,9);assert.equal(chunks.reduce((n,c)=>n+c.w*c.h,0),5120*4480);assert.ok(chunks.every(c=>c.w<=2240&&c.h<=1920));
 const radius=groundViewRadius(1280,800,1),base={x:1120,y:1010},initial=chunksToPrepare(chunks,new Set(),base,radius,true);assert.equal(initial.length,4);assert.ok(initial.every(c=>!c.outer));
 const loaded=new Set(initial.map(c=>c.id)),far={x:4650,y:3700};const pending=chunksToPrepare(chunks,loaded,far,radius);assert.ok(pending.some(c=>c.outer&&c.distance===0));
 const local=chunksToPrepare(chunks,loaded,base,radius);assert.equal(local.length,0);
});
