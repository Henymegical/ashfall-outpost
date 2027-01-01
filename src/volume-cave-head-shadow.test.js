import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CAVE_POINT_SHADOW_FACES,cavePointShadowUV,caveHeadShadowGLSL,caveShadowChunkInRange,caveShadowChunkInFace} from './volume-cave-head-shadow.js';
import {vadd,vnorm,vscale,vsub,vlength,vdot} from '../shared/simulation/planet-volume.js';
test('all six cube faces use the WebGL cubemap direction convention',()=>{
 for(const [i,f] of CAVE_POINT_SHADOW_FACES.entries()){
  assert.deepEqual(cavePointShadowUV(f.dir),{face:i,u:.5,v:.5});
  assert.equal(vdot(f.dir,f.right),0);assert.equal(vdot(f.dir,f.up),0);assert.equal(vdot(f.right,f.up),0);
  for(const [u,v] of [[.15,.22],[.9,.8],[.49,.73]]){
   const ray=vnorm(vadd(f.dir,vadd(vscale(f.right,2*u-1),vscale(f.up,2*v-1))));
   const uv=cavePointShadowUV(ray);assert.equal(uv.face,i);assert.ok(Math.abs(uv.u-u)<1e-10&&Math.abs(uv.v-v)<1e-10);
   const again=vnorm(vadd(f.dir,vadd(vscale(f.right,2*uv.u-1),vscale(f.up,2*uv.v-1))));assert.ok(vlength(vsub(again,ray))<1e-10);
  }
 }
});
test('the cave shadow shader uses world radial range and bounded cache fade',()=>{
 const glsl=caveHeadShadowGLSL();assert.match(glsl,/textureCube\(uCaveHeadShadow,ray\)/);assert.match(glsl,/distance\(uHeadSource,uCaveShadowSource\)/);assert.match(glsl,/d>300\./);assert.match(glsl,/smoothstep\(13\.,31\./);
});

test('near-light physical chunk AABBs exclude unrelated faces and distant terrain',()=>{
 const o=[0,0,0],x=CAVE_POINT_SHADOW_FACES[0],nx=CAVE_POINT_SHADOW_FACES[1];
 assert.ok(caveShadowChunkInRange([400,0,0],o));assert.ok(!caveShadowChunkInRange([440,0,0],o));
 assert.ok(caveShadowChunkInFace([300,0,0],o,x));assert.ok(!caveShadowChunkInFace([300,0,0],o,nx));
 assert.ok(!caveShadowChunkInFace([180,460,0],o,x));assert.ok(caveShadowChunkInFace([180,435,0],o,x));
});
