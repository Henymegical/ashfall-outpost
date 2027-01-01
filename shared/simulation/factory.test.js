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
