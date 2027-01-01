import test from 'node:test';import assert from 'node:assert/strict';
import {volumeTestRequested,volumeSaveKey,volumeTestURL,seedVolumeTestCopy} from './volume-test-access.js';
test('only solo can request test mode and its save copy is isolated and never overwritten',()=>{
 const store=new Map(),storage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
 const normal=volumeSaveKey(7),trial=volumeSaveKey(7,true),raw={version:2,seed:7,testKitIssued:true,units:[{id:'one'}],research:{volume:{ironDelivered:0}}};store.set(normal,JSON.stringify(raw));
 assert.ok(volumeTestRequested('?world=volume&test=1'));assert.equal(volumeTestRequested('?world=volume&coop=online&test=1'),false);assert.equal(volumeTestRequested('?coop=local&test=1'),false);assert.equal(volumeTestURL('https://game.example/?coop=online',true),null);assert.match(volumeTestURL('https://game.example/?world=volume&seed=7',true),/test=1/);assert.doesNotMatch(volumeTestURL('https://game.example/?world=volume&test=1',false),/test=/);
 assert.ok(seedVolumeTestCopy(storage,7));const copy=JSON.parse(store.get(trial));assert.deepEqual(copy.units,raw.units);assert.equal(copy.testKitIssued,undefined);assert.equal(store.get(normal),JSON.stringify(raw));store.set(trial,'kept');assert.equal(seedVolumeTestCopy(storage,7),false);assert.equal(store.get(trial),'kept');
});
