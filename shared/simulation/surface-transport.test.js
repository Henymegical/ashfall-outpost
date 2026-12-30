import {test} from 'node:test';
import assert from 'node:assert/strict';
import {configureDockRoute,createSurfaceTransport,serializeSurfaceTransport,stepSurfaceTransport,DOCK_CHARGE_MS,DOCK_SPEED,DOCK_BUFFER,activeDockCarrier,recoverSurfaceCargo,dockKey} from './surface-transport.js';
const dock=(x,y)=>({kind:'dock',x,y,w:96,h:64,hp:100,powered:true,enabled:true,elapsed:DOCK_CHARGE_MS,filter:'hematite',routeTo:'',hematite:0});
test('surface cargo follows exact world positions, leaves the buffer once, pauses on a disabled receiver and returns empty',()=>{
 const a=dock(1000,1000),b=dock(4000,1000),units=[a,b],state=createSurfaceTransport();a.hematite=12;
 assert.equal(configureDockRoute(units,a,dockKey(b),3).error,'research-incomplete');assert.equal(configureDockRoute(units,a,dockKey(b),4).error,null);
 assert.equal(stepSurfaceTransport(units,state,50).launched,1);assert.equal(a.hematite,4);let c=activeDockCarrier(state,a);assert.equal(c.count,8);assert.equal(b.hematite,0);
 const start={x:c.x,y:c.y};stepSurfaceTransport(units,state,1000);assert.equal(c.x-start.x,DOCK_SPEED);assert.equal(c.y,start.y);assert.equal(b.hematite,0);
 const restored=createSurfaceTransport(serializeSurfaceTransport(state));c=activeDockCarrier(restored,a);assert.equal(c.count,8);
 b.powered=false;stepSurfaceTransport(units,restored,20000);assert.equal(c.status,'waiting-power');assert.equal(c.count,8);assert.equal(b.hematite,0);
 b.powered=true;b.ore=DOCK_BUFFER-3;stepSurfaceTransport(units,restored,50);assert.equal(b.hematite,3);assert.equal(c.count,5);assert.equal(c.status,'waiting-buffer');
 b.ore=0;stepSurfaceTransport(units,restored,50);assert.equal(b.hematite,8);assert.equal(c.count,0);assert.equal(c.returning,true);
 stepSurfaceTransport(units,restored,20000);assert.equal(restored.carriers.length,0);assert.equal(a.hematite+b.hematite,12);
});
test('destroyed dock never silently loses real in-flight resources; recovery is range-checked and exactly once',()=>{
 const a=dock(1000,1000),b=dock(4000,1000),state=createSurfaceTransport(),units=[a,b];a.hematite=8;configureDockRoute(units,a,dockKey(b),4);stepSurfaceTransport(units,state,50);stepSurfaceTransport(units,state,1200);
 const c=state.carriers[0],x=c.x,y=c.y;b.hp=0;a.hp=0;stepSurfaceTransport(units,state,50);assert.equal(c.status,'stranded');assert.equal(c.count,8);assert.equal(c.x,x);
 const p={x:0,y:0,zone:'surface',bag:{}};assert.equal(recoverSurfaceCargo(state,p,c.id).error,'out-of-range');
 Object.assign(p,{x,y});assert.equal(recoverSurfaceCargo(state,p,c.id).moved,8);assert.equal(p.bag.hematite,8);assert.equal(recoverSurfaceCargo(state,p,c.id).error,'out-of-range');
 stepSurfaceTransport(units,state,50);assert.equal(state.carriers.length,0);
});
test('long range and unavailable routes are explicit; no launch without real charge and destination capacity',()=>{
 const a=dock(1000,1000),b=dock(40000,1000),s=createSurfaceTransport(),units=[a,b];a.hematite=8;
 assert.equal(configureDockRoute(units,a,dockKey(b),4).error,'route-too-far');assert.equal(configureDockRoute(units,a,dockKey(a),8).error,'no-target');assert.equal(configureDockRoute(units,a,dockKey(b),8).error,null);
 a.elapsed=DOCK_CHARGE_MS-1;assert.equal(stepSurfaceTransport(units,s,50).launched,0);a.elapsed=DOCK_CHARGE_MS;b.ore=DOCK_BUFFER;assert.equal(stepSurfaceTransport(units,s,50).launched,0);b.ore=0;
 assert.equal(stepSurfaceTransport(units,s,50).launched,1);configureDockRoute(units,a,'',8);assert.equal(s.carriers[0].target,dockKey(b));
});
import {createGroundResearch} from './ground-research.js';
test('ground certification recognizes only actual distant deliveries, not launch, near shuffling or returned cargo',()=>{
 const a=dock(1000,1000),b=dock(2000,1000),state=createSurfaceTransport(),r=createGroundResearch();a.hematite=8;configureDockRoute([a,b],a,dockKey(b),4);
 stepSurfaceTransport([a,b],state,50,r);assert.equal(r.surfaceFreight,0);
 stepSurfaceTransport([a,b],state,6000,r);assert.equal(r.surfaceFreight,8);
 stepSurfaceTransport([a,b],state,6000,r);assert.equal(r.surfaceFreight,8);
 const short=dock(1400,1000),s=createSurfaceTransport();a.elapsed=DOCK_CHARGE_MS;a.hematite=8;configureDockRoute([a,short],a,dockKey(short),4);
 stepSurfaceTransport([a,short],s,50,r);stepSurfaceTransport([a,short],s,3000,r);assert.equal(short.hematite,8);assert.equal(r.surfaceFreight,8);
});
