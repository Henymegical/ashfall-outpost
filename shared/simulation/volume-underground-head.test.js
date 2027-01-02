import test from 'node:test';import assert from 'node:assert/strict';
import {createPlanetVolume,starterGeologyBodies,vadd,vnorm,vscale,vsub,volumeDepth,excavateVolume,sampleVolumeDensity} from './planet-volume.js';
import {createVolumePlayer,stepVolumePlayer} from './planet-volume-player.js';
import {createUndergroundHead,advanceUndergroundHead,HEAD_CYCLE,HEAD_CAPACITY} from './volume-underground-head.js';
function fixture(material='hematite'){const world=createPlanetVolume(7),body=starterGeologyBodies(world).find(p=>p.material===material),actor=createVolumePlayer(world,{position:body.air});for(let i=0;i<100&&!actor.grounded;i++)stepVolumePlayer(world,actor,{x:0,y:0,yaw:0},50);const origin=vadd(actor.position,vscale(vnorm(actor.position),16)),head=createUndergroundHead(world,actor.position,vnorm(vsub(body.contact,origin)));assert.ok(head.ok);return {world,head,actor};}
test('anchored head accumulates finite mineral into a bounded buffer, pauses without power, and never sinks',()=>{
 const {world,head}=fixture(),base=[...head.base];assert.ok(volumeDepth(world,base)>180);assert.equal(advanceUndergroundHead(world,head,HEAD_CYCLE,{powered:false}).changed,0);assert.equal(world.edits.size,0);
 const produced={};let cycles=0,batches=0,peak=0;for(let i=0;i<200;i++){
  const before=Object.values(head.buffer).reduce((a,b)=>a+b,0),r=advanceUndergroundHead(world,head,HEAD_CYCLE);if(r.changed){assert.ok(head.feet.every(p=>sampleVolumeDensity(world,p)>1),'a cutter never undermines its own real support');const cargo=Object.values(head.buffer).reduce((a,b)=>a+b,0);assert.ok(cargo<=HEAD_CAPACITY&&cargo>=before);assert.equal(cargo-before,Object.values(r.reward).reduce((a,b)=>a+b,0));for(const [k,n] of Object.entries(r.reward))produced[k]=(produced[k]??0)+n;cycles++;peak=Math.max(peak,cargo);}
  if(head.reason==='buffer-full'){const cargo=JSON.stringify(head.buffer),edits=world.edits.size;assert.equal(advanceUndergroundHead(world,head,HEAD_CYCLE).changed,0);assert.equal(JSON.stringify(head.buffer),cargo);assert.equal(world.edits.size,edits);head.buffer={};head.witness={};batches++;}
  if(['vein-exhausted-or-out-of-reach','foundation-protected'].includes(head.reason))break;
 }
 assert.ok(cycles>2&&produced.hematite>10&&peak>=8&&batches<cycles);assert.ok(world.edits.size>30);assert.deepEqual(head.base,base);console.log('prototype finite batched output',produced,'cycles',cycles,'peak',peak,'batches',batches);
});
test('a removed support stops the physical head instead of moving it into the excavation',()=>{const {world,head}=fixture();const base=[...head.base];excavateVolume(world,head.feet[0],26);const r=advanceUndergroundHead(world,head,HEAD_CYCLE);assert.equal(r.changed,0);assert.equal(head.reason,'foundation-lost');assert.deepEqual(head.base,base);});

test('a real fixed cutter automatically fills the real guided capsule without taking anything from the miner',async()=>{
 const {createVolumeHaulRoute,createVolumeHaulCapsule}=await import('./volume-haul-line.js');const {naturalMouth}=await import('./planet-volume.js');const {advanceHeadHaulCycle}=await import('./volume-head-haul-cycle.js');
 const {world,head}=fixture(),mouth=naturalMouth(world),body=starterGeologyBodies(world)[0],route=createVolumeHaulRoute(world,[mouth.approach,...mouth.tunnel.slice(0,6),body.air]),capsule=createVolumeHaulCapsule(route),surface={},collected={};assert.ok(route.ok);let revision=0;
 for(let tick=0;tick<6000;tick++){
  const r=advanceHeadHaulCycle(world,route,capsule,head,surface,100,{powered:true,revision});assert.ok(!r.error);if(r.cut.changed)revision++;
  for(const [k,n] of Object.entries(surface)){collected[k]=(collected[k]??0)+n;surface[k]=0;}
  if((collected.hematite??0)>=8)break;
 }
 assert.ok(collected.hematite>=8);assert.ok(world.edits.size>0);console.log('automatic physical raw delivery prototype',collected);
});

test('anchored head collision arms after the miner leaves and is local to the same cave floor',async()=>{const {withUndergroundHeadCollision,undergroundHeadOverlaps}=await import('./volume-underground-head.js');const {planetTangentBasis}=await import('./planet-camera.js');const {world,head}=fixture(),f=planetTangentBasis(head.base),near=vadd(head.base,vscale(f.right,17)),far=vadd(head.base,vscale(f.right,30)),above=vadd(head.base,vscale(f.up,50));const collision=withUndergroundHeadCollision(()=>false,()=>head);assert.equal(collision(head.base),false);head.collisionActive=true;assert.ok(collision(head.base)&&collision(near));assert.equal(collision(far),false);assert.equal(collision(above),false);const c=collision.contact(near);assert.ok(c&&c.normal.every(Number.isFinite));assert.equal(undergroundHeadOverlaps(head,far,24),false);});

test('paused cutter does not cut another voxel, but drains its bounded witnessed cargo in a partial real capsule',async()=>{
 const {createVolumeHaulRoute,createVolumeHaulCapsule}=await import('./volume-haul-line.js');const {naturalMouth}=await import('./planet-volume.js');const {advanceHeadHaulCycle}=await import('./volume-head-haul-cycle.js');
 const {world,head}=fixture(),mouth=naturalMouth(world),body=starterGeologyBodies(world)[0],route=createVolumeHaulRoute(world,[mouth.approach,...mouth.tunnel.slice(0,6),body.air]),capsule=createVolumeHaulCapsule(route),surface={};assert.ok(route.ok);
 const cut=advanceUndergroundHead(world,head,HEAD_CYCLE);assert.ok(cut.changed&&Object.values(cut.reward).some(n=>n>0));assert.ok(Object.values(head.buffer).reduce((a,b)=>a+b,0)<8);const before=world.edits.size,expected={...head.buffer};head.enabled=false;
 for(let t=0;t<1200;t++){advanceHeadHaulCycle(world,route,capsule,head,surface,100,{powered:true,revision:world.edits.size});if(capsule.mode==='upper'&&Object.values(surface).reduce((a,b)=>a+b,0)>=Object.values(expected).reduce((a,b)=>a+b,0))break;}
 assert.equal(world.edits.size,before);for(const [k,n] of Object.entries(expected))assert.equal(surface[k],n);assert.ok(Object.values(head.buffer).every(n=>n===0));assert.equal(capsule.mode,'upper');assert.equal(head.reason,'disabled');
});

test('automatic head sends the mounted mineral ahead of waste, preserves every byproduct and verified tag',async()=>{
 const {createVolumeHaulRoute,createVolumeHaulCapsule}=await import('./volume-haul-line.js');const {naturalMouth}=await import('./planet-volume.js');const {advanceHeadHaulCycle}=await import('./volume-head-haul-cycle.js');
 const {world,head}=fixture(),mouth=naturalMouth(world),body=starterGeologyBodies(world)[0],route=createVolumeHaulRoute(world,[mouth.approach,...mouth.tunnel.slice(0,6),body.air]),capsule=createVolumeHaulCapsule(route,{mode:'lower'}),surface={};assert.ok(route.ok);assert.equal(head.material,'hematite');
 // Deliberately mixed bounded test fixture, representing one completed cut.
 head.enabled=false;head.buffer={stone:14,hematite:2};head.witness={stone:14,hematite:2};const originalEdits=world.edits.size;
 const r=advanceHeadHaulCycle(world,route,capsule,head,surface,100);assert.equal(r.loaded,8);assert.equal(capsule.mode,'up');assert.deepEqual(capsule.cargo,{hematite:2,stone:6});assert.deepEqual(capsule.autoCargo,{hematite:2,stone:6});assert.equal(head.buffer.stone,8);assert.equal(head.buffer.hematite,0);
 surface.stone=7;const arrive=advanceHeadHaulCycle(world,route,capsule,head,surface,30000);assert.equal(arrive.haul.unloaded,1);assert.equal(surface.hematite,1);assert.equal(arrive.haul.autoUnloaded.hematite,1);assert.equal(capsule.cargo.hematite,1);assert.equal(capsule.cargo.stone,6);
 const collected={hematite:1,stone:0};surface.stone=0;surface.hematite=0;
 for(let tick=0;tick<2000;tick++){advanceHeadHaulCycle(world,route,capsule,head,surface,100);for(const [k,n] of Object.entries(surface)){collected[k]=(collected[k]??0)+n;surface[k]=0;}if(collected.stone===14&&collected.hematite===2)break;}
 assert.deepEqual(collected,{hematite:2,stone:14});assert.equal(world.edits.size,originalEdits);assert.ok(Object.values(head.buffer).every(n=>n===0));
});

test('depleted cutter does not rescan unchanged or remotely edited terrain, but a nearby physical edit invalidates its negative target',async()=>{
 const {undergroundHeadTarget}=await import('./volume-underground-head.js'),{planetSurfaceRadius}=await import('./planet-volume.js'),{world,head}=fixture();
 for(let i=0;i<200;i++){advanceUndergroundHead(world,head,HEAD_CYCLE);if(head.reason==='buffer-full'){head.buffer={};head.witness={};}if(['vein-exhausted-or-out-of-reach','foundation-protected'].includes(head.reason))break;}
 const blocked=undergroundHeadTarget(world,head);assert.ok(blocked.error);let reads=0;const get=world.baseNodes.get.bind(world.baseNodes);world.baseNodes.get=k=>{reads++;return get(k);};
 const quiet=()=>{reads=0;const r=advanceUndergroundHead(world,head,50);assert.equal(r.changed,0);assert.equal(head.reason,blocked.error);return reads;};
 assert.ok(quiet()<30);for(let i=0;i<30;i++)assert.ok(quiet()<30);
 const n=vnorm([-1,.3,1]),far=vscale(n,planetSurfaceRadius(world,n)-16);assert.ok(excavateVolume(world,far,32).changed);assert.ok(quiet()<30,'unrelated surface cut must not rescan');
 let edit;for(const x of [100,120,140,80])for(const side of [0,48,-48,80,-80]){if(edit?.changed)continue;const near=vadd(head.origin,vadd(vscale(head.axis,x),vscale(head.side,side)));if(sampleVolumeDensity(world,near)>5)edit=excavateVolume(world,near,24);}assert.ok(edit?.changed,'actual nearby modification');
 const exact=undergroundHeadTarget(world,head);reads=0;const r=advanceUndergroundHead(world,head,50);assert.equal(r.changed,0);assert.ok(reads>30,'near edit retriggers physical lane scan');
 assert.equal(head.reason,exact.error??null);
 if(exact.error){reads=0;advanceUndergroundHead(world,head,50);assert.ok(reads<30);}
});
