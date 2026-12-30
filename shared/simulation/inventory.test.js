import {test} from 'node:test';
import assert from 'node:assert/strict';
import {unit,supply,tick} from './factory.js';
import {craft,craftLimit,depositResource,withdrawResource,withdrawAll,recoverCargoForDismantle,totalCargo,STORAGE_CAPACITY} from './inventory.js';

const bag=()=>({ore:10,metal:10,stone:10,fiber:10,crystal:10});
test('crafting uses exact ingredients, quantities and output stacks',()=>{
  const b=bag(),stock={belt:1};
  assert.equal(craftLimit('belt',b),10);
  assert.equal(craft('belt',3,b,stock),6);
  assert.equal(b.metal,7);assert.equal(stock.belt,7);
  assert.equal(craft('furnace',2,b,stock),2);
  assert.equal(b.stone,0);assert.equal(b.ore,6);
  assert.equal(craft('furnace',1,b,stock),0);
  assert.equal(craft('belt',-1,b,stock),0);
  assert.equal(craft('relay',1,b,stock),0);
  assert.equal(b.metal,7);assert.equal(stock.furnace,2);
});
test('warehouse moves all material types both ways without loss',()=>{
  const p=unit('crate',0,0),b=bag();
  for(const key of Object.keys(b))assert.equal(depositResource(p,b,key,5),5);
  assert.equal(totalCargo(p),25);
  assert.equal(withdrawResource(p,b,'stone',2),2);
  assert.equal(withdrawAll(p,b),23);
  assert.equal(totalCargo(p),0);
  assert.deepEqual(b,bag());
});
test('shared warehouse capacity clamps transfers',()=>{
  const p=unit('crate',0,0),b={ore:100,metal:100};
  assert.equal(depositResource(p,b,'ore'),100);
  assert.equal(depositResource(p,b,'metal'),STORAGE_CAPACITY-100);
  assert.equal(totalCargo(p),STORAGE_CAPACITY);
  assert.equal(b.metal,80);
  assert.equal(depositResource(p,b,'metal'),0);
  assert.equal(withdrawResource(p,b,'ore',5),5);
  assert.equal(depositResource(p,b,'metal',10),5);
  assert.equal(totalCargo(p),STORAGE_CAPACITY);
});
test('furnace accepts ore only; input and output buffers are accessible',()=>{
  const p=unit('furnace',0,0),b=bag();
  assert.equal(depositResource(p,b,'ore'),8);
  assert.equal(depositResource(p,b,'metal'),0);
  p.metal=4;p.elapsed=1200;
  assert.equal(withdrawResource(p,b,'metal',1),1);
  assert.equal(p.elapsed,1200);
  assert.equal(withdrawResource(p,b,'ore'),8);
  assert.equal(p.elapsed,0);
  assert.equal(b.ore,10);assert.equal(b.metal,11);
});
test('drill output can be collected without resetting a mining cycle',()=>{
  const p=unit('drill',0,0),b=bag();
  p.ore=3;p.elapsed=2100;
  assert.equal(depositResource(p,b,'ore',2),0);
  assert.equal(withdrawResource(p,b,'ore',2),2);
  assert.equal(p.ore,1);assert.equal(p.elapsed,2100);
});
test('factory stops at full storage and resumes after taking cargo',()=>{
  const belt=unit('belt',0,0,0),crate=unit('crate',32,0);
  const units=[belt,crate,unit('machine',0,128),unit('relay',256,256)];
  supply(units);belt.ore=1;crate.stone=STORAGE_CAPACITY;
  tick(units,900);assert.equal(belt.ore,1);assert.equal(crate.ore,0);
  const b=bag();withdrawResource(crate,b,'stone',1);
  tick(units,50);assert.equal(belt.ore,0);assert.equal(crate.ore,1);
  assert.equal(totalCargo(crate),STORAGE_CAPACITY);
});

test('dismantling cannot erase capped medgel or partly empty a blocked warehouse',()=>{
 const p=unit('crate',0,0),b={medgel:2,ore:4};p.medgel=2;p.ore=6;
 assert.equal(recoverCargoForDismantle(p,b),false);assert.deepEqual(b,{medgel:2,ore:4});assert.equal(p.medgel,2);assert.equal(p.ore,6);
 b.medgel=1;assert.equal(recoverCargoForDismantle(p,b),true);assert.deepEqual(b,{medgel:3,ore:10});assert.equal(totalCargo(p),0);
});
