import test from 'node:test';import assert from 'node:assert/strict';
import {vnorm,vdot,vsub,vlength} from './planet-volume.js';
import {volumeCachedRadial,volumeDistanceMemo,volumePropHorizon} from './volume-spatial-memo.js';
test('exact spatial memo follows mutable world coordinates and moving actor instead of retaining old positions',()=>{
 const p=[-10,30,3072],q=[0,20,3080],eye=[10,20,3300],check=()=>{assert.deepEqual(volumeCachedRadial(p),vnorm(p));assert.equal(volumeDistanceMemo(p,q),vlength(vsub(p,q)));assert.equal(volumePropHorizon(p,eye),vdot(vnorm(p),vsub(eye,p)));};check();const radial=volumeCachedRadial(p);assert.equal(radial,volumeCachedRadial(p));q[0]+=17;eye[1]-=80;check();assert.equal(volumeCachedRadial(p),radial);p[2]-=60;check();assert.notEqual(volumeCachedRadial(p),radial);p.splice(0,3,0,0,0);check();assert.deepEqual(volumeCachedRadial(p),[0,0,1]);
});
