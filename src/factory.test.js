import {test} from 'node:test';
import assert from 'node:assert/strict';
import {unit,supply,tick,take,outputCell} from './factory.js';
import {gameState} from './world.js';

function setup(){
  const nodes=[unit('drill',0,0,0),unit('belt',64,0,1),unit('furnace',64,32,0),
    unit('crate',128,32),unit('machine',0,128),unit('relay',256,256)];
  supply(nodes);
  return nodes;
}
function run(nodes,ms){
  for(let i=0;i<ms;i+=50)tick(nodes,50);
}
test('90 degree turn, refining, collection',()=>{
  const nodes=setup();
  run(nodes,8000);
  assert.equal(nodes[3].metal,1);
  const old=gameState.metal;
  take(nodes[3]);
  take(nodes[3]);
  assert.equal(gameState.metal,old+1);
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
