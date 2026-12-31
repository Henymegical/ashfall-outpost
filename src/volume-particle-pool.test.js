import test from 'node:test';
import assert from 'node:assert/strict';
import {createVolumeParticlePool,createParticleEmissionBudget,PARTICLE_KIND,particleRandom,VOLUME_PARTICLE_STRIDE} from './volume-particle-pool.js';
const config=(priority=0)=>({position:[0,0,3072],velocity:[4,0,2],acceleration:[0,0,-1],color:[.4,.7,.9],size:3,opacity:.8,life:1,kind:PARTICLE_KIND.spore,priority});
test('fixed world-space pool advances, fades and reuses slots without memory growth',()=>{
 const p=createVolumeParticlePool(16);for(let i=0;i<16;i++)assert.ok(p.spawn(config()));
 assert.equal(p.metrics.count,16);assert.equal(p.spawn(config()),false);p.advance(.1);
 const r=p.pack([0,0,3072]);assert.equal(r.count,16);assert.ok(r.data[0]>.3&&r.data[0]<.5&&r.data[2]>3072);assert.ok(r.data[7]>0&&r.data[7]<.8);
 assert.equal(p.pack([3000,0,3072]).count,0);
 for(let i=0;i<12;i++)p.advance(.1);assert.equal(p.metrics.count,0);assert.ok(p.spawn(config()));p.clear();assert.equal(p.metrics.count,0);
});
test('action priority can replace ambient; ambient cannot replace action',()=>{
 const p=createVolumeParticlePool(8);for(let i=0;i<8;i++)p.spawn(config());p.advance(.1);
 for(let i=0;i<8;i++)assert.ok(p.spawn(config(3)));assert.equal(p.metrics.evicted,8);
 assert.equal(p.spawn(config()),false);assert.equal(p.metrics.count,8);
});
test('1024 active emitters cannot exceed the global particle budget',()=>{
 const p=createVolumeParticlePool(),budget=createParticleEmissionBudget(72,16),r=particleRandom(7);let emitted=0;
 for(let frame=0;frame<600;frame++){
  p.advance(1/60);budget.advance(1/60);
  for(let i=0;i<1024;i++){if(r()>.3)continue;if(!budget.take())break;emitted+=p.spawn(config(1))?1:0;}
 }
 assert.ok(emitted<=16+72*10&&emitted>700);assert.ok(p.metrics.count<=96);assert.equal(p.pack([0,0,3072]).data.length%VOLUME_PARTICLE_STRIDE,0);
});
test('invalid input cannot insert NaN vertices or consume a bounded slot',()=>{
 const pool=createVolumeParticlePool(8);
 for(const bad of [{...config(),position:[]},{...config(),velocity:[1,2,NaN]},{...config(),acceleration:[0,Infinity,0]},{...config(),color:[1,2]},{...config(),size:-1}])assert.equal(pool.spawn(bad),false);
 assert.equal(pool.metrics.count,0);
});
test('surface and cave particles preserve their layer independently of numeric kind',()=>{
 const p=createVolumeParticlePool(4);p.spawn({...config(),cave:true});p.spawn({...config(),cave:false});p.advance(.1);
 const r=p.pack([0,0,3072]);assert.equal(r.count,2);assert.equal(r.caveCount,1);assert.equal(r.surfaceCount,1);assert.equal(r.data[11],1);assert.equal(r.data[VOLUME_PARTICLE_STRIDE+11],0);
});
