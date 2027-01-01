import test from 'node:test';
import assert from 'node:assert/strict';
import {volumeParticleEmitterActive,volumeMiningParticleFace,miningParticleColor,volumeFloraParticleProfile} from './volume-particle-effects.js';
import {createPlanetVolume,manualVolumeDigPlan,sampleVolumeDensity,vlength,vsub,vnorm,vscale} from '../shared/simulation/planet-volume.js';
import {raycastVolume} from '../shared/simulation/planet-volume-mesh.js';
import {createVolumeParticlePool,PARTICLE_SOURCE,PARTICLE_KIND} from './volume-particle-pool.js';

test('conveyors, lamps and core never emit particles even when powered; generator can',()=>{
 const p={hp:1,powered:true,enabled:true,ore:9};
 for(const kind of ['belt','lamp','relay'])assert.equal(volumeParticleEmitterActive({...p,kind}),false);
 assert.ok(volumeParticleEmitterActive({...p,kind:'machine'}));assert.equal(volumeParticleEmitterActive({...p,kind:'machine',powered:false}),false);
 assert.ok(volumeParticleEmitterActive({kind:'drill',hp:1,powered:true,process:'ore'}));
});

test('active cutter samples spread across the real excavation face and stay on actual rock',()=>{
 const w=createPlanetVolume(7),h=raycastVolume(w,[0,0,3125],[0,0,-1],100),plan=manualVolumeDigPlan(w,h),points=volumeMiningParticleFace(w,h);
 assert.equal(points.length,9);assert.ok(Math.max(...points.map(p=>vlength(vsub(p.point,h.point))))>plan.faceRadius*.75);
 for(const p of points){assert.ok(Math.abs(sampleVolumeDensity(w,p.point))<.2);assert.ok(vlength(vsub(p.point,plan.center))<=plan.radius+2);assert.ok(p.material);}
 const center=w.mouth.tunnel.at(-1),deep=raycastVolume(w,center,vscale(vnorm(center),-1),150),d=manualVolumeDigPlan(w,deep),face=volumeMiningParticleFace(w,deep);
 assert.ok(face.length>=5);assert.ok(Math.max(...face.map(p=>vlength(vsub(p.point,deep.point))))>d.faceRadius*.55);
 assert.ok(face.every(p=>Math.abs(sampleVolumeDensity(w,p.point))<.2&&vlength(vsub(p.point,d.center))<=d.radius+2&&p.material));
});

test('mineral chips and dust retain the actual material hue rather than a generic brown',()=>{
 const h=miningParticleColor('hematite'),q=miningParticleColor('crystal'),s=miningParticleColor('sulfur',true),g=miningParticleColor('resonite',true);
 assert.ok(h[0]>h[1]&&h[0]>h[2]);assert.ok(q[1]>q[0]&&q[1]>q[2]);assert.ok(s[0]>s[2]&&s[1]>s[2]);assert.ok(g[2]>g[0]);assert.notDeepEqual(h,q);assert.notDeepEqual(s,g);
});

test('source labels survive packing without increasing the 48-byte GPU vertex',()=>{
 const p=createVolumeParticlePool(8),base={position:[0,0,3072],velocity:[0,0,2],size:5,life:1};
 for(const sourceId of [PARTICLE_SOURCE.drill,PARTICLE_SOURCE.footstep,PARTICLE_SOURCE['mining-impact']])assert.ok(p.spawn({...base,sourceId}));
 const b=p.pack([0,0,3072]);assert.equal(b.data.byteLength,3*48);assert.deepEqual([...b.sourceIds],[2,9,12]);
});


test('nearby reproductive motes have a distinct bounded seed profile instead of amplifying all atmosphere',()=>{
 const surface=volumeFloraParticleProfile('garden'),cave=volumeFloraParticleProfile('root',true);
 assert.equal(surface.kind,PARTICLE_KIND.pollen);assert.equal(cave.kind,PARTICLE_KIND.pollen);
 assert.ok(surface.size[1]<=7&&cave.size[1]<surface.size[1]&&surface.opacity<=1&&cave.life[1]<=5);
 assert.ok(surface.color[1]>surface.color[0]&&surface.color[1]>surface.color[2]);
 assert.ok(cave.color[0]>cave.color[1]&&cave.color[2]>cave.color[1]);
 const pool=createVolumeParticlePool(8);assert.ok(pool.spawn({...surface,position:[0,0,3072],velocity:[0,0,2],size:surface.size[0],life:surface.life[0],sourceId:PARTICLE_SOURCE['surface-flora']}));
 pool.advance(.1);const batch=pool.pack([0,0,3072]);assert.equal(batch.data.byteLength,48);assert.equal(batch.data[8],PARTICLE_KIND.pollen);
});
