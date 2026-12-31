import test from 'node:test';
import assert from 'node:assert/strict';
import {CaveRenderCache} from './cave-render-cache.js';
test('recent texture is retained and reused, while active backing floors and dirty excavations stay safe',()=>{
 const removed=[],cache=new CaveRenderCache(k=>removed.push(k),{maxEntries:2,maxBytes:40});
 const a=cache.store('a','a1',{pixel:1},20);const b=cache.store('b','b1',{pixel:2},15);
 assert.equal(cache.take('a'),null,'active backing floor cannot be mutated by reuse');
 cache.release(a);const again=cache.take('a');assert.equal(again,a);cache.dirty(again);cache.release(again);assert.deepEqual(removed,['a1']);assert.equal(cache.take('a'),null);
 const c=cache.store('c','c1',{pixel:3},20);cache.release(b);cache.release(c);const d=cache.store('d','d1',{pixel:4},15);assert.ok(removed.includes('b1'));assert.equal(cache.info.count,2);assert.ok(cache.info.bytes<=40);cache.release(d);assert.equal(cache.take('d'),d);
});
