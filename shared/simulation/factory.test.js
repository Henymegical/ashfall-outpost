import {test} from 'node:test';
import assert from 'node:assert/strict';
import {unit,tick,rotateOutput,rotateBody,outputCell,volumeCargoRouteStatus} from './factory.js';
test('spherical Z stays on the chosen face and actual cargo follows the selected lane',()=>{
 const p=Object.assign(unit('furnace',3200,3008,0,0),{volumeGrid:true,powered:true}),a=Object.assign(unit('belt',3264,3008,0),{volumeGrid:true,powered:true}),b=Object.assign(unit('belt',3264,3040,0),{volumeGrid:true,powered:true}),units=[p,a,b];
 p.metal=1;tick(units,50);assert.equal(a.metal,1);assert.equal(b.metal,0);assert.equal(p.metal,0);
 rotateOutput(p);assert.equal(p.dir,0);assert.equal(p.portLane,1);assert.deepEqual([outputCell(p).x,outputCell(p).y],[3264,3040]);p.metal=1;tick(units,50);assert.equal(a.metal,1);assert.equal(b.metal,1);assert.equal(p.metal,0);
 rotateOutput(p);assert.equal(p.dir,0);assert.equal(p.portLane,0);rotateBody(p);assert.equal(p.dir,1);assert.equal(p.portLane,1);assert.deepEqual([outputCell(p).x,outputCell(p).y],[3232,3072]);rotateOutput(p);assert.equal(p.dir,1);assert.equal(p.portLane,0);
 rotateOutput(a);assert.equal(a.dir,0,'single-cell conveyor rotates with R, not lane toggle');assert.equal(a.portLane,0);
});
test('surface haul route reports the exact broken cell and recovers after replacement',()=>{
 const make=(kind,x,y,dir)=>Object.assign(unit(kind,x,y,dir),{volumeGrid:true,powered:true});
 const source=make('freight',3200,3040,0),a=make('belt',3264,3040,3),b=make('belt',3264,3008,2),warehouse=make('crate',3200,3008,0),units=[source,a,warehouse];
 source.hematite=2;const read=()=>volumeCargoRouteStatus(source,units,['hematite','stone']);
 assert.deepEqual(read(),{status:'gap',cell:{x:3264,y:3008},belts:1});
 units.push(b);assert.equal(read().status,'connected');assert.equal(read().belts,2);
 b.dir=1;assert.equal(read().status,'direction');b.dir=2;
 b.powered=false;assert.equal(read().status,'unpowered');b.powered=true;
 warehouse.stone=10000;assert.equal(read().status,'full');warehouse.stone=0;
 a.hematite=1;assert.equal(read().status,'connected','moving cargo is not blocked by itself');
 b.hp=0;assert.equal(read().status,'gap');
});

test('inspection sees real output, traffic, partial blockage and restoration without mutating authority',async()=>{
 const {volumeOutputRouteDetails}=await import('./factory.js');
 const U=(...args)=>Object.assign(unit(...args),{powered:true}),f=U('furnace',3200,3040,0),b1=U('belt',3264,3040,0),b2=U('belt',3296,3040,0),receiver=U('cooler',3328,3040,0),units=[f,b1,b2,receiver];
 const read=()=>volumeOutputRouteDetails(f,units);
 assert.equal(read().status,'empty');f.water=2;f.ore=8; b2.stone=1;
 const before=JSON.stringify(units),partial=read();assert.equal(partial.status,'partial');assert.equal(partial.sourceCount,2,'input ore is not a furnace output');assert.equal(partial.transitCount,1);
 assert.deepEqual(partial.rows,[{key:'water',source:2,transit:0,status:'ready'},{key:'stone',source:0,transit:1,status:'receiver'}]);assert.equal(JSON.stringify(units),before,'inspection is read-only');
 receiver.water=4;assert.equal(read().status,'blocked');b2.stone=0;assert.equal(read().status,'full');receiver.water=3;assert.equal(read().status,'connected');
 b2.powered=false;assert.equal(read().status,'unpowered');b2.powered=true;b2.dir=2;assert.equal(read().status,'direction');b2.dir=0;b2.hp=0;assert.equal(read().status,'gap');b2.hp=100;b2.water=1;b2.elapsed=900;tick(units,50);assert.equal(receiver.water,4,'same physical destination receives cargo after repair');assert.equal(read().status,'full');
});
test('inspection detects a closed loop, an empty route and ignores assembler/furnace inputs',async()=>{
 const {volumeOutputRouteDetails,cargoOutputResources}=await import('./factory.js');const U=(...args)=>Object.assign(unit(...args),{powered:true});
 const a=U('belt',3200,3040,0),b=U('belt',3232,3040,1),c=U('belt',3232,3072,2),d=U('belt',3200,3072,3),units=[a,b,c,d];a.ore=1;
 assert.equal(volumeOutputRouteDetails(a,units).status,'loop');assert.equal(volumeOutputRouteDetails(a,units).sourceCount,1);d.dir=2;assert.equal(volumeOutputRouteDetails(a,units).status,'gap');
 const f=U('furnace',3200,3040,0);f.filter='steel';f.iron=6;assert.ok(!cargoOutputResources(f).includes('iron'));assert.equal(volumeOutputRouteDetails(f,[f]).sourceCount,0);
 const m=U('assembler',3200,3040,0);m.process='circuit';m.contact=4;assert.ok(!cargoOutputResources(m).includes('contact'));assert.equal(volumeOutputRouteDetails(m,[m]).sourceCount,0);
});

test('demand feeder return is not falsely diagnosed as a permanent blockage',async()=>{
 const {volumeOutputRouteDetails}=await import('./factory.js');const U=(...args)=>Object.assign(unit(...args),{powered:true});
 const stock=U('crate',3200,2976,0),feeder=U('feeder',3168,2976,2),furnace=U('furnace',3104,2976,3),units=[stock,feeder,furnace];feeder.filter='auto';feeder.circuit=1;feeder.elapsed=900;
 const r=volumeOutputRouteDetails(feeder,units);assert.equal(r.status,'returning');assert.equal(r.returning,'circuit');tick(units,50);assert.equal(stock.circuit,1);assert.equal(feeder.circuit,0);
});
