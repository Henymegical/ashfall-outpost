import {test} from 'node:test';
import assert from 'node:assert/strict';
import {unit} from './factory.js';
import {craft,craftLimit,depositResource,withdrawResource,withdrawAll,recoverCargoForDismantle,totalCargo,STORAGE_CAPACITY,resourceKeys} from './inventory.js';
const U=(kind)=>({...unit(kind,3072,3072),volumeGrid:true});
test('craft batches pay exact resources and output at the real yield',()=>{
 const bag={metal:3},stock={belt:1};assert.equal(craftLimit('belt',bag),3);assert.equal(craft('belt',4,bag,stock),0);assert.equal(craft('belt',3,bag,stock),6);assert.equal(bag.metal,0);assert.equal(stock.belt,7);
});
test('all materials fit the same storage, capacity is shared and quantities conserve mass',()=>{
 const p=U('crate'),bag=Object.fromEntries(resourceKeys.map(k=>[k,1]));for(const k of resourceKeys)assert.equal(depositResource(p,bag,k),1);assert.equal(totalCargo(p),resourceKeys.length);assert.equal(withdrawAll(p,bag),resourceKeys.length);assert.ok(resourceKeys.every(k=>bag[k]===1));
 assert.equal(depositResource(p,{ore:200},'ore'),STORAGE_CAPACITY);assert.equal(depositResource(p,{stone:5},'stone'),0);
 assert.equal(withdrawResource(p,bag,'ore',5),5);assert.equal(p.ore,STORAGE_CAPACITY-5);
});
test('dismantling cannot erase capped medgel or partly empty a blocked unit',()=>{
 const p=U('crate'),bag={medgel:3};p.medgel=1;p.ore=8;assert.equal(recoverCargoForDismantle(p,bag),false);assert.equal(p.ore,8);assert.equal(p.medgel,1);bag.medgel=2;assert.equal(recoverCargoForDismantle(p,bag),true);assert.equal(bag.ore,8);assert.equal(bag.medgel,3);
});
