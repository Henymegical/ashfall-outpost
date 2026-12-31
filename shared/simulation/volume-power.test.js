import test from 'node:test';
import assert from 'node:assert/strict';
import {unit,supply} from './factory.js';
import {volumePowerInRange} from './volume-power.js';
import {volumeGridNeighbor,canonicalVolumeCell} from './volume-grid.js';

const U=(kind,x,y)=>({...unit(kind,x,y),volumeGrid:true});
test('normal spherical power is local and can be extended by a second physical generator',()=>{
 const core=U('relay',2880,3040),gen=U('machine',3008,2944),near=U('drill',3200,3136),far=U('furnace',4000,3104),opposite=U('belt',19456,11264),list=[core,gen,near,far,opposite];
 assert.equal(supply(list),true);assert.equal(near.powered,true);assert.equal(far.powered,false);assert.equal(opposite.powered,false);
 const extension=U('machine',3968,3008);list.push(extension);supply(list);assert.equal(far.powered,true);assert.equal(opposite.powered,false);
 gen.enabled=false;supply(list);assert.equal(near.powered,false);assert.equal(far.powered,true);
 core.enabled=false;assert.equal(supply(list),false);assert.equal(far.powered,false);
 supply(list,true);assert.equal(far.powered,true);assert.equal(opposite.powered,true);assert.equal(gen.powered,false);
});
test('power uses actual spherical distance across chart seams, not atlas coordinates',()=>{
 const a=canonicalVolumeCell([1,0,1]),b=[0,1,2,3].map(d=>volumeGridNeighbor(a,d)).find(q=>q.face!==a.face);
 assert.ok(b&&Math.hypot(a.x-b.x,a.y-b.y)>1000);
 assert.ok(volumePowerInRange({...a,w:32,h:32},{...b,w:32,h:32}));
 const c=canonicalVolumeCell([-1,0,-1]);assert.equal(volumePowerInRange({...a,w:32,h:32},{...c,w:32,h:32}),false);
});
