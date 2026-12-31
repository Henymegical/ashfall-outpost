import test from 'node:test';
import assert from 'node:assert/strict';
import {wantVolumeBeltBatch} from './volume-belt-batch.js';
test('large factory starts instancing at 64 live belts, remains stable until 40',()=>{
 assert.equal(wantVolumeBeltBatch(false,63),false);assert.equal(wantVolumeBeltBatch(false,64),true);
 assert.equal(wantVolumeBeltBatch(true,63),true);assert.equal(wantVolumeBeltBatch(true,40),true);assert.equal(wantVolumeBeltBatch(true,39),false);
});
test('explicit compatibility and developer modes override the hysteresis',()=>{
 assert.equal(wantVolumeBeltBatch(true,1024,'0'),false);assert.equal(wantVolumeBeltBatch(false,1,'1'),true);
});
