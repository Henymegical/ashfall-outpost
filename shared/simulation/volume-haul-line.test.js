import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlanetVolume,naturalMouth,starterGeologyBodies,planetSurfaceRadius,vnorm,vscale,vlength,vsub,applyVolumeEdits,VOLUME_VOXEL,excavateVolume} from './planet-volume.js';
import {createVolumeHaulRoute,volumeHaulPosition,createVolumeHaulCapsule,callVolumeHaulDown,loadVolumeHaul,unloadVolumeHaulAtLower,sendVolumeHaulUp,advanceVolumeHaul} from './volume-haul-line.js';
const setup=()=>{const world=createPlanetVolume(7),m=naturalMouth(world),iron=starterGeologyBodies(world)[0];return {world,m,iron,route:createVolumeHaulRoute(world,[m.approach,...m.tunnel.slice(0,6),iron.air])};};

test('a real natural cave gallery supports a physical cable, but an undug radial shaft is obstructed',()=>{
 const {world,m,iron,route}=setup();assert.ok(route.ok&&route.length>500);assert.deepEqual(volumeHaulPosition(route,0),route.upper);assert.deepEqual(volumeHaulPosition(route,route.length),route.lower);
 const r=vnorm(iron.air),surface=vscale(r,planetSurfaceRadius(world,r)+20),shaft=createVolumeHaulRoute(world,[surface,iron.air]);assert.equal(shaft.ok,false);assert.equal(shaft.reason,'rock-in-cable-path');
 assert.ok(route.length>vlength(vsub(surface,iron.air))*2,'a physically excavated alternative shaft could be much shorter');
});
test('real basket requires landing proximity, travels through world coordinates, pauses on power loss and retains overflow',()=>{
 const {world,route}=setup(),capsule=createVolumeHaulCapsule(route),bag={hematite:6,resonite:5};
 assert.equal(callVolumeHaulDown(route,capsule,volumeHaulPosition(route,route.length/2)),false);
 assert.equal(callVolumeHaulDown(route,capsule,route.upper),true);
 const first=advanceVolumeHaul(world,route,capsule,1000);assert.equal(first.moved,38);assert.ok(vlength(vsub(first.position,route.upper))>30);
 assert.equal(advanceVolumeHaul(world,route,capsule,2000,{powered:false}).moved,0);
 advanceVolumeHaul(world,route,capsule,30000);assert.equal(capsule.mode,'lower');assert.deepEqual(volumeHaulPosition(route,capsule.distance),route.lower);
 assert.equal(loadVolumeHaul(route,capsule,route.upper,bag,'hematite',6),0);
 assert.equal(loadVolumeHaul(route,capsule,route.lower,bag,'hematite',6),6);assert.equal(loadVolumeHaul(route,capsule,route.lower,bag,'resonite',5),2);
 assert.equal(unloadVolumeHaulAtLower(route,capsule,route.lower,bag,'resonite',1),1);assert.equal(loadVolumeHaul(route,capsule,route.lower,bag,'resonite',1),1);
 assert.deepEqual(bag,{hematite:0,resonite:3});assert.equal(sendVolumeHaulUp(route,capsule,route.lower),true);
 const mid=advanceVolumeHaul(world,route,capsule,1000);assert.equal(mid.moved,38);assert.ok(mid.position&&capsule.mode==='up');
 const restored=createVolumeHaulCapsule(route,JSON.parse(JSON.stringify(capsule)));assert.equal(restored.distance,capsule.distance);assert.deepEqual(restored.cargo,capsule.cargo);
 const upper={stone:6};const arrival=advanceVolumeHaul(world,route,restored,30000,{upperBuffer:upper,bufferCapacity:8});assert.equal(arrival.unloaded,2);assert.equal(restored.mode,'upper');assert.equal(restored.cargo.hematite,4);
 assert.equal(advanceVolumeHaul(world,route,restored,100,{upperBuffer:upper,bufferCapacity:8}).unloaded,0);
 upper.stone=0;assert.equal(advanceVolumeHaul(world,route,restored,100,{upperBuffer:upper,bufferCapacity:8}).unloaded,6);assert.deepEqual(upper,{stone:0,hematite:6,resonite:2});assert.equal(advanceVolumeHaul(world,route,restored,100,{upperBuffer:upper,bufferCapacity:8}).unloaded,0);
});
test('a changed rock voxel stops the same real cargo in transit, and cleared passage resumes without duplicating it',()=>{
 const {world,route,m}=setup(),capsule=createVolumeHaulCapsule(route,{mode:'up',distance:route.length,cargo:{hematite:4}}),before=advanceVolumeHaul(world,route,capsule,1000,{revision:0});
 assert.equal(before.moved,38);const wall=m.tunnel[3],base=wall.map(v=>Math.floor(v/VOLUME_VOXEL)),edits=[];
 for(let x=0;x<=1;x++)for(let y=0;y<=1;y++)for(let z=0;z<=1;z++)edits.push([[base[0]+x,base[1]+y,base[2]+z].join(':'),1024,10]);
 applyVolumeEdits(world,edits);
 const blocked=advanceVolumeHaul(world,route,capsule,3000,{revision:1});assert.equal(blocked.blocked,true);assert.equal(blocked.moved,0);assert.equal(capsule.cargo.hematite,4);
 const cut=excavateVolume(world,wall,42);assert.ok(!cut.error);
 // A full cut is required, not just removal of one obstructing voxel.
 const restored=advanceVolumeHaul(world,route,capsule,1000,{revision:2});assert.equal(restored.blocked,false);assert.equal(restored.moved,38);assert.equal(capsule.cargo.hematite,4);
});

test('laying a cable follows successive server actor positions and cannot jump straight underground',async()=>{
 const {beginVolumeHaulTrace,appendVolumeHaulTrace,finishVolumeHaulTrace}=await import('./volume-haul-line.js');
 const {vadd}=await import('./planet-volume.js');
 const {world,route}=setup(),feet=p=>vadd(p,vscale(vnorm(p),-15));
 const trace=beginVolumeHaulTrace(world,route.upper,feet(route.upper));assert.ok(trace);
 for(let d=8;d<route.length;d+=8)assert.equal(appendVolumeHaulTrace(world,trace,feet(volumeHaulPosition(route,d))),true);
 assert.equal(appendVolumeHaulTrace(world,trace,feet(route.lower)),true);
 const laid=finishVolumeHaulTrace(world,trace,feet(route.lower));assert.ok(laid.ok);assert.ok(laid.length>500&&laid.points.length<80);
 const cheat=beginVolumeHaulTrace(world,route.upper,feet(route.upper));assert.equal(appendVolumeHaulTrace(world,cheat,feet(route.lower)),false);assert.equal(finishVolumeHaulTrace(world,cheat,feet(route.lower)).ok,false);
});

test('backtracking an already laid route retracts close anchors instead of inventing a cable through rock',async()=>{
 const {beginVolumeHaulTrace,appendVolumeHaulTrace,finishVolumeHaulTrace}=await import('./volume-haul-line.js');
 const {vadd}=await import('./planet-volume.js');
 const {world,route}=setup(),feet=p=>vadd(p,vscale(vnorm(p),-15)),trace=beginVolumeHaulTrace(world,route.upper,feet(route.upper));
 for(let d=8;d<=96;d+=8)assert.equal(appendVolumeHaulTrace(world,trace,feet(volumeHaulPosition(route,d))),true);
 const initial=trace.length;
 for(let d=88;d>=32;d-=8)assert.equal(appendVolumeHaulTrace(world,trace,feet(volumeHaulPosition(route,d))),true);
 assert.ok(trace.length<initial);
 for(let d=40;d<route.length;d+=8)assert.equal(appendVolumeHaulTrace(world,trace,feet(volumeHaulPosition(route,d))),true);
 appendVolumeHaulTrace(world,trace,feet(route.lower));const laid=finishVolumeHaulTrace(world,trace,feet(route.lower));assert.ok(laid.ok&&laid.length<route.length+40);
});

test('a blocked draft can recover only by physically returning to its last valid sample',async()=>{
 const {beginVolumeHaulTrace,appendVolumeHaulTrace}=await import('./volume-haul-line.js');const {vadd}=await import('./planet-volume.js');const {world,route}=setup(),feet=p=>vadd(p,vscale(vnorm(p),-15));
 const trace=beginVolumeHaulTrace(world,route.upper,feet(route.upper));for(let d=8;d<=48;d+=8)assert.ok(appendVolumeHaulTrace(world,trace,feet(volumeHaulPosition(route,d))));
 assert.equal(appendVolumeHaulTrace(world,trace,feet(route.lower)),false);assert.equal(trace.blocked,'discontinuous-player-path');assert.equal(appendVolumeHaulTrace(world,trace,feet(volumeHaulPosition(route,100))),false);
 assert.equal(appendVolumeHaulTrace(world,trace,feet(volumeHaulPosition(route,48))),true);assert.equal(trace.blocked,null);assert.equal(appendVolumeHaulTrace(world,trace,feet(volumeHaulPosition(route,56))),true);
});

test('a tensioned cable removes real open-air zigzags without accumulating the walked distance',async()=>{
 const {beginVolumeHaulTrace,appendVolumeHaulTrace}=await import('./volume-haul-line.js');const {vadd,vlength,vsub}=await import('./planet-volume.js');
 const {world,route}=setup(),feet=p=>vadd(p,vscale(vnorm(p),-15)),trace=beginVolumeHaulTrace(world,route.upper,feet(route.upper));
 let walked=0,last=route.upper;
 // A player overshoots a waypoint, turns around, and walks back along the
 // same gallery several times. Slack must not consume the 1.8 km cable stock.
 for(let k=0;k<8;k++){for(let d=8;d<=96;d+=8){const p=volumeHaulPosition(route,d);walked+=vlength(vsub(p,last));last=p;assert.ok(appendVolumeHaulTrace(world,trace,feet(p)));}for(let d=88;d>=8;d-=8){const p=volumeHaulPosition(route,d);walked+=vlength(vsub(p,last));last=p;assert.ok(appendVolumeHaulTrace(world,trace,feet(p)));}}
 assert.ok(walked>1200);assert.ok(trace.length<150);assert.equal(trace.blocked,null);
});
