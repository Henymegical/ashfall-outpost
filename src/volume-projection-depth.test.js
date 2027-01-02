import {test} from 'node:test';
import assert from 'node:assert/strict';
import {volumeClipZ,volumeDepthLens,volumeMappedDepth} from './volume-projection-depth.js';
test('hardware clip plane intersects the same physical edge at near and far, even with an endpoint behind the eye',()=>{
 for(const perspective of [0,.16,.5,1]){
  const c={near:3,far:4300,distance:580,perspective},[wn,wf]=volumeDepthLens(c);
  const a=-80,b=90,t=(c.near-a)/(b-a);
  const za=volumeClipZ(c,a),zb=volumeClipZ(c,b),at=za+(zb-za)*t;
  assert.ok(Math.abs(at+wn)<1e-10);
  assert.ok(Math.abs(volumeClipZ(c,c.far)-wf)<1e-10);
  for(const z of [3.1,10,50,400,580,2000,4299]){
   const f=(z-c.near)/(c.far-c.near),w=wn+(wf-wn)*f;
   assert.ok(Math.abs((volumeClipZ(c,z)/w+1)*.5-volumeMappedDepth(c,f))<1e-10);
  }
  assert.ok(volumeMappedDepth(c,.2)<volumeMappedDepth(c,.3));
 }
});

import {volumeBackdropDepthRange} from './volume-projection-depth.js';
test('the far backdrop remains inside the perspective clip volume and receives its bias only after clipping',()=>{
 for(const perspective of [0,.16,.4,.75,1]){
  const c={near:3,far:4200,distance:580,perspective},[nearRange,farRange]=volumeBackdropDepthRange(c),[wn,wf]=volumeDepthLens(c);
  assert.ok(nearRange>0&&nearRange<.08);assert.equal(farRange,1);
  // Unlike the old positive clip-Z shift, the hardware clipping planes are unchanged.
  assert.equal(volumeClipZ(c,c.near),-wn);assert.ok(Math.abs(volumeClipZ(c,c.far)-wf)<1e-8);
  const a=volumeMappedDepth(c,(c.distance-c.near)/(c.far-c.near)),b=volumeMappedDepth(c,(c.distance+15-c.near)/(c.far-c.near));
  assert.ok(Math.abs(nearRange+(1-nearRange)*a-b)<1e-10,'intended 15m bias at focus distance');
  for(const z of [3.1,10,50,400,580,2000,4199]){const depth=volumeMappedDepth(c,(z-c.near)/(c.far-c.near));assert.ok(nearRange+(1-nearRange)*depth<1);}
 }
 const perspective={near:3,far:4200,distance:580,perspective:1};
 assert.ok(volumeClipZ(perspective,580,15)>580,'old far-shell bug: positive clip-Z bias exceeded clip W');
 assert.ok(volumeClipZ(perspective,580)<580,'real vertex survives clipping');
});

import {volumeBiasedClipZ} from './volume-projection-depth.js';
test('rooted art bias maps the actual physical height to hardware depth without shrinking its screen plane',()=>{
 for(const perspective of [0,.16,.45,1]){const c={near:3,far:680,distance:80,perspective};for(const z of [4,6,40,80,300,670])for(const bias of [-30,-4,-.12,0,4,30]){
  const w=c.distance*(1-perspective)+z*perspective,adjusted=Math.max(c.near+.001,Math.min(c.far-.001,z+bias)),expected=bias===0?volumeMappedDepth(c,(z-c.near)/(c.far-c.near)):volumeMappedDepth(c,(adjusted-c.near)/(c.far-c.near));
  assert.ok(Math.abs((volumeBiasedClipZ(c,z,bias)/w+1)*.5-expected)<1e-8);
 }}
 const c={near:3,far:680,distance:80,perspective:1},wall=volumeMappedDepth(c,(45-3)/677);
 assert.ok((volumeClipZ(c,80,-20)/80+1)*.5<wall,'old clip-space bias falsely drew the rear card over a wall');
 assert.ok((volumeBiasedClipZ(c,80,-20)/80+1)*.5>wall,'actual 60m physical depth is behind the 45m wall');
 assert.equal(volumeBiasedClipZ(c,2,20),volumeClipZ(c,2),'behind near plane stays clipped');
 assert.equal(volumeBiasedClipZ(c,700,-30),volumeClipZ(c,700),'beyond far plane stays clipped');
});
