import {test} from 'node:test';
import assert from 'node:assert/strict';
import {unit,tick,rotateOutput,rotateBody,outputCell} from './factory.js';
test('spherical Z stays on the chosen face and actual cargo follows the selected lane',()=>{
 const p=Object.assign(unit('furnace',3200,3008,0,0),{volumeGrid:true,powered:true}),a=Object.assign(unit('belt',3264,3008,0),{volumeGrid:true,powered:true}),b=Object.assign(unit('belt',3264,3040,0),{volumeGrid:true,powered:true}),units=[p,a,b];
 p.metal=1;tick(units,50);assert.equal(a.metal,1);assert.equal(b.metal,0);assert.equal(p.metal,0);
 rotateOutput(p);assert.equal(p.dir,0);assert.equal(p.portLane,1);assert.deepEqual([outputCell(p).x,outputCell(p).y],[3264,3040]);p.metal=1;tick(units,50);assert.equal(a.metal,1);assert.equal(b.metal,1);assert.equal(p.metal,0);
 rotateOutput(p);assert.equal(p.dir,0);assert.equal(p.portLane,0);rotateBody(p);assert.equal(p.dir,1);assert.equal(p.portLane,1);assert.deepEqual([outputCell(p).x,outputCell(p).y],[3232,3072]);rotateOutput(p);assert.equal(p.dir,1);assert.equal(p.portLane,0);
 rotateOutput(a);assert.equal(a.dir,0,'single-cell conveyor rotates with R, not lane toggle');assert.equal(a.portLane,0);
});
