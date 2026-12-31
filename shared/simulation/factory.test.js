import {test} from 'node:test';
import assert from 'node:assert/strict';
import {unit,supply,tick,take,outputCell,outputPort,rotateOutput,beltInput,connectBelts,drillContact,drillOre} from './factory.js';
import {createBag} from './world.js';

function setup(){
  const nodes=[unit('drill',0,0,0),unit('belt',64,0,1),unit('furnace',64,32,0),
    unit('crate',128,32),unit('machine',0,128),unit('relay',256,256)];
  supply(nodes);
  return nodes;
}
function run(nodes,ms){
  nodes.testOre??=nodes.filter(p=>p.kind==='drill').map(p=>{
    const {x,y}=drillContact(p);return {x:Math.floor(x/32)*32,y:Math.floor(y/32)*32,w:32,h:32,reserve:1000};
  });
  for(let i=0;i<ms;i+=50)tick(nodes,50,nodes.testOre);
}
test('90 degree turn, refining, collection',()=>{
  const nodes=setup();
  run(nodes,8000);
  assert.equal(nodes[3].metal,1);
  const bag=createBag();
  take(nodes[3],bag);
  take(nodes[3],bag);
  assert.equal(bag.metal,1);
});
test('power cut freezes work and cargo',()=>{
  const nodes=setup();
  run(nodes,4400);
  assert.equal(nodes[1].ore,1);
  nodes[4].enabled=false;
  supply(nodes);
  run(nodes,9000);
  assert.equal(nodes[1].elapsed,400);
  nodes[4].enabled=true;
  supply(nodes);
  run(nodes,3600);
  assert.equal(nodes[3].metal,1);
});
test('blocked output buffers material and resumes without loss',()=>{
  const nodes=setup();
  nodes[1].dir=0;
  run(nodes,60000);
  assert.equal(nodes[0].ore,8);
  assert.equal(nodes[1].ore,1);
  nodes[0].enabled=false;
  nodes[1].dir=1;
  supply(nodes);
  run(nodes,5000);
  assert.equal(nodes[3].metal,1);
  assert.equal(nodes[0].ore,8);
});

test('small cells and rectangular footprints',()=>{
  for(const [kind,cells] of Object.entries({belt:1,crate:2,drill:4,furnace:4,machine:4,turret:4,relay:16})){
    const p=unit(kind,0,0);
    assert.equal(p.w*p.h/1024,cells);
  }
  assert.equal(unit('crate',0,0,1).h,64);
  assert.deepEqual(outputCell(unit('drill',64,64,2)),{x:32,y:64});
  assert.deepEqual(outputCell(unit('drill',64,64,1)),{x:64,y:128});
});
test('input accepts any occupied cell of a large machine',()=>{
  const units=[unit('drill',64,0,1),unit('belt',64,64,1),unit('furnace',32,96,0),
    unit('crate',96,96),unit('machine',0,0),unit('relay',256,256)];
  supply(units);run(units,8000);assert.equal(units[3].metal,1);
});
test('outlet indicator marks the matching boundary on all four sides',()=>{
  const expected=[{x:128,y:80},{x:80,y:128},{x:64,y:80},{x:80,y:64}];
  for(const kind of ['drill','furnace'])for(let dir=0;dir<4;dir++){
    assert.deepEqual(outputPort(unit(kind,64,64,dir)),expected[dir]);
  }
});
test('Q cycles every outlet cell around a 2x2 machine, not just four faces',()=>{
  const expected=[[64,0],[64,32],[32,64],[0,64],[-32,32],[-32,0],[0,-32],[32,-32]];
  for(const kind of ['drill','furnace']){
    const p=unit(kind,0,0,0);
    for(const [x,y] of expected){
      assert.deepEqual(outputCell(p),{x,y});
      rotateOutput(p);
    }
    assert.deepEqual(outputCell(p),{x:64,y:0});
  }
  const belt=unit('belt',0,0,0);
  rotateOutput(belt);
  assert.equal(belt.dir,1);
});
test('material enters the selected second outlet lane',()=>{
  const drill=unit('drill',0,0,0);
  const first=unit('belt',64,0,0),second=unit('belt',64,32,0);
  const nodes=[drill,first,second,unit('machine',0,128),unit('relay',256,256)];
  rotateOutput(drill);supply(nodes);run(nodes,4000);
  assert.equal(first.ore,0);assert.equal(second.ore,1);
});
test('belt shape follows adjacency before any cargo, after rotation and removal',()=>{
  const inlet=unit('belt',0,0,0),corner=unit('belt',32,0,1);
  connectBelts([inlet,corner]);
  assert.equal(corner.inDir,0);
  assert.equal(corner.ore,0);
  inlet.dir=3;
  connectBelts([inlet,corner]);
  assert.equal(corner.inDir,1);
  inlet.dir=0;corner.dir=2;
  assert.equal(beltInput(corner,[inlet,corner]),2);
  corner.dir=1;connectBelts([corner]);assert.equal(corner.inDir,1);
});
test('drill extracts only the physical cell beneath its bit and stops when empty',()=>{
  const drill=unit('drill',0,0);
  drill.powered=true;
  const wrong={x:64,y:0,w:32,h:32,reserve:10};
  const right={x:0,y:32,w:32,h:32,reserve:1};
  assert.equal(drillOre(drill,[wrong]),undefined);
  tick([drill],4000,[wrong]);assert.equal(drill.ore,0);
  tick([drill],4000,[wrong,right]);assert.equal(drill.ore,1);assert.equal(right.reserve,0);
  tick([drill],8000,[wrong,right]);assert.equal(drill.ore,1);assert.equal(wrong.reserve,10);
});


test('test power bypasses the generator and core, runs actual production, and preserves local switches',()=>{
 const nodes=setup().filter(p=>!['relay','machine'].includes(p.kind));
 assert.equal(supply(nodes),false);assert.ok(nodes.every(p=>!p.powered));
 assert.equal(supply(nodes,true),true);assert.ok(nodes.every(p=>p.powered));
 run(nodes,8000);assert.equal(nodes.find(p=>p.kind==='crate').metal,1);
 const drill=nodes.find(p=>p.kind==='drill');drill.enabled=false;supply(nodes,true);assert.equal(drill.powered,false);
 supply(nodes,false);assert.ok(nodes.every(p=>!p.powered));assert.equal(drill.enabled,false);
});

test('cached topology reacts to rotation, moved cells, same-length replacement and power changes',()=>{
 const a=unit('belt',0,0,0),b=unit('belt',32,0,0),c=unit('crate',64,0,0),units=[a,b,c];
 const refresh=()=>supply(units,true);refresh();a.ore=1;tick(units,900);assert.equal(b.ore,1);tick(units,900);assert.equal(c.ore,1);
 b.dir=1;c.x=32;c.y=32;a.ore=1;tick(units,900);assert.equal(b.ore,1);tick(units,900);assert.equal(c.ore,2);
 const fresh=unit('crate',32,32,0);units[2]=fresh;refresh();a.ore=1;tick(units,900);tick(units,900);assert.equal(fresh.ore,1);assert.equal(c.ore,2);
 fresh.enabled=false;supply(units,true);a.ore=1;tick(units,900);tick(units,900);assert.equal(fresh.ore,1);assert.equal(b.ore,1);
 fresh.enabled=true;supply(units,true);tick(units,50);assert.equal(fresh.ore,2);
});
import {rotateBody} from './factory.js';
test('body quarter-turn preserves outlet relative to the chassis and turns a rectangular store',()=>{
 const p=unit('furnace',0,0,0,0),old=outputCell(p);rotateBody(p);assert.equal(p.dir,1);assert.equal(p.portLane,1);assert.notDeepEqual(outputCell(p),old);
 const crate=unit('crate',0,0,2);assert.deepEqual([crate.w,crate.h],[64,32]);rotateBody(crate);assert.deepEqual([crate.w,crate.h,crate.dir],[32,64,3]);rotateBody(crate);assert.deepEqual([crate.w,crate.h,crate.dir],[64,32,0]);
});
test('ghost heading uses cached real incoming layout and invalidates after any source rotation or replacement',()=>{
 const source=unit('belt',0,0,0),ghost=unit('belt',32,0,1),nodes=[source];
 assert.equal(beltInput(ghost,nodes),0);
 source.dir=3;assert.equal(beltInput(ghost,nodes),1);
 nodes[0]=unit('belt',32,-32,1);assert.equal(beltInput(ghost,nodes),1);
 ghost.dir=0;assert.equal(beltInput(ghost,nodes),1);
 nodes[0].y=-64;assert.equal(beltInput(ghost,nodes),0);
});

test('spherical Z stays on the chosen face and actual cargo follows the selected lane',()=>{
 const p=Object.assign(unit('furnace',3200,3008,0,0),{volumeGrid:true,powered:true}),a=Object.assign(unit('belt',3264,3008,0),{volumeGrid:true,powered:true}),b=Object.assign(unit('belt',3264,3040,0),{volumeGrid:true,powered:true}),units=[p,a,b];
 p.metal=1;tick(units,50);assert.equal(a.metal,1);assert.equal(b.metal,0);assert.equal(p.metal,0);
 rotateOutput(p);assert.equal(p.dir,0);assert.equal(p.portLane,1);assert.deepEqual([outputCell(p).x,outputCell(p).y],[3264,3040]);p.metal=1;tick(units,50);assert.equal(a.metal,1);assert.equal(b.metal,1);assert.equal(p.metal,0);
 rotateOutput(p);assert.equal(p.dir,0);assert.equal(p.portLane,0);rotateBody(p);assert.equal(p.dir,1);assert.equal(p.portLane,1);assert.deepEqual([outputCell(p).x,outputCell(p).y],[3232,3072]);rotateOutput(p);assert.equal(p.dir,1);assert.equal(p.portLane,0);
 rotateOutput(a);assert.equal(a.dir,0,'single-cell conveyor rotates with R, not lane toggle');assert.equal(a.portLane,0);
});
