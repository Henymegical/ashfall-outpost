import {test} from 'node:test';import assert from 'node:assert/strict';
import {volumeVisualProjectile,sampleVolumeProjectile} from './volume-projectile-motion.js';
test('visual projectile smoothly reaches confirmed endpoint without extrapolation',()=>{
 let m=volumeVisualProjectile(null,{prev:[0,0,0],position:[40,0,0]},100,50);
 assert.deepEqual(sampleVolumeProjectile(m,125),[20,0,0]);assert.deepEqual(sampleVolumeProjectile(m,999),[40,0,0]);
 assert.equal(volumeVisualProjectile(m,{prev:[0,0,0],position:[40,0,0]},125,50),m);
 m=volumeVisualProjectile(m,{prev:[40,0,0],position:[80,0,0]},125,50);assert.deepEqual(sampleVolumeProjectile(m,125),[20,0,0]);assert.deepEqual(sampleVolumeProjectile(m,175),[80,0,0]);
});

test('visual projectile follows actual curved path nodes, rather than clipping the slope chord',()=>{const m=volumeVisualProjectile(null,{prev:[0,0,0],position:[40,0,0],path:[[0,0,0],[20,10,0],[40,0,0]]},100,50);assert.deepEqual(sampleVolumeProjectile(m,125),[20,10,0]);assert.deepEqual(sampleVolumeProjectile(m,150),[40,0,0]);});
