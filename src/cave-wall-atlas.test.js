import test from 'node:test';
import assert from 'node:assert/strict';
import {packWallFrames,wallAngleKey} from './cave-wall-atlas.js';
test('wall atlas compacts exact bounds without changing size or overlapping pixels',()=>{
 const frames=Array.from({length:32},(_,i)=>({width:30+i%15,height:38+i%22,id:i})),p=packWallFrames(frames);
 assert.ok(p.width*p.height<32*126*104*.45);
 for(const [i,a] of p.frames.entries()){
  assert.equal(a.width,frames[i].width);assert.equal(a.height,frames[i].height);
  assert.ok(a.sx+a.width<=p.width&&a.sy+a.height<=p.height);
  for(const b of p.frames.slice(i+1))assert.ok(a.sx+a.width<=b.sx||b.sx+b.width<=a.sx||a.sy+a.height<=b.sy||b.sy+b.height<=a.sy);
 }
 assert.equal(wallAngleKey(-30),wallAngleKey(330));assert.equal(wallAngleKey(60),wallAngleKey(420));
});
