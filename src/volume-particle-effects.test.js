import test from 'node:test';
import assert from 'node:assert/strict';
import {volumeParticleEmitterActive,volumeMiningParticleFace} from './volume-particle-effects.js';
import {createPlanetVolume,manualVolumeDigPlan,sampleVolumeDensity,vlength,vsub,vnorm,vscale} from '../shared/simulation/planet-volume.js';
import {raycastVolume} from '../shared/simulation/planet-volume-mesh.js';
import {createVolumeParticlePool,PARTICLE_SOURCE} from './volume-particle-pool.js';

test('conveyors never emit dust even when loaded and powered; existing core, generator, lamp can',()=>{
 const p={hp:1,powered:true,enabled:true,ore:9};
 assert.equal(volumeParticleEmitterActive({...p,kind:'belt'}),false);
 for(const kind of ['lamp','relay','machine']){assert.ok(volumeParticleEmitterActive({...p,kind}));assert.equal(volumeParticleEmitterActive({...p,kind,powered:false}),false);}
 assert.ok(volumeParticleEmitterActive({kind:'drill',hp:1,powered:true,process:'ore'}));
});

test('active cutter samples spread across the real excavation face and stay on actual rock',()=>{
 const w=createPlanetVolume(7),h=raycastVolume(w,[0,0,3125],[0,0,-1],100),plan=manualVolumeDigPlan(w,h),points=volumeMiningParticleFace(w,h);
 assert.equal(points.length,9);assert.ok(Math.max(...points.map(p=>vlength(vsub(p,h.point))))>plan.faceRadius*.75);
 for(const p of points){assert.ok(Math.abs(sampleVolumeDensity(w,p))<.2);assert.ok(vlength(vsub(p,plan.center))<=plan.radius+2);}
 const center=w.mouth.tunnel.at(-1),deep=raycastVolume(w,center,vscale(vnorm(center),-1),150),d=manualVolumeDigPlan(w,deep),face=volumeMiningParticleFace(w,deep);
 assert.ok(face.length>=5);assert.ok(Math.max(...face.map(p=>vlength(vsub(p,deep.point))))>d.faceRadius*.55);
 assert.ok(face.every(p=>Math.abs(sampleVolumeDensity(w,p))<.2&&vlength(vsub(p,d.center))<=d.radius+2));
});

test('source labels survive packing without increasing the 48-byte GPU vertex',()=>{
 const p=createVolumeParticlePool(8),base={position:[0,0,3072],velocity:[0,0,2],size:5,life:1};
 for(const sourceId of [PARTICLE_SOURCE.drill,PARTICLE_SOURCE.footstep,PARTICLE_SOURCE['mining-impact']])assert.ok(p.spawn({...base,sourceId}));
 const b=p.pack([0,0,3072]);assert.equal(b.data.byteLength,3*48);assert.deepEqual([...b.sourceIds],[2,9,12]);
});
