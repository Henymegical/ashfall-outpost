import test from 'node:test';
import assert from 'node:assert/strict';
import {stoneContactShadow,anchoredShadowOffset,stemContactShadow} from './contact-shadow.js';
test('every stone contact shadow stays under the actual fragment, independent of the cell center',()=>{
 for(const r of [3.5,6,10,17])for(const x of [-23,0,23])for(const y of [-12,0,12]){
   const layers=stoneContactShadow(x,y,r);assert.equal(layers.length,3);
   for(const p of layers){assert.ok(Math.abs(p.x-x)<=1.2);assert.ok(Math.abs(p.y-y)<r*.5+.7);assert.ok(p.w<=r*2.15&&p.h<=r*1.05);assert.ok(p.alpha<=.3);}
 }
});
test('directional shadow never leaves the small footprint at any yaw',()=>{
 for(const [w,h] of [[15,8],[26,15],[100,60],[170,100]])for(let a=0;a<360;a++){
  const t=a*Math.PI/180,p=anchoredShadowOffset(15*Math.cos(t),15*Math.sin(t),w,h);
  assert.ok(Math.hypot(p.x,p.y)<=Math.min(w*.18,h*.26,12)+1e-8);
 }
});

test('shelf mushroom contact shades are positioned on each individual stem',()=>{
 for(const cap of [4,7,11])for(const x of [-15,0,15])for(const y of [-8,0,8]){
   for(const p of stemContactShadow(x,y,cap)){assert.equal(p.x,x);assert.ok(Math.abs(p.y-y)<1);assert.ok(p.w<7&&p.h<4);}
 }
});
