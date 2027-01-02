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
