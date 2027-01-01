import test from 'node:test';import assert from 'node:assert/strict';import {volumeLodSeam,volumeLodSeamGLSL} from './volume-lod-seam.js';
test('the actual ready adjacent chunks drive a continuous seam instead of a hard square edge',()=>{
 const readiness={'-1:0:12':1,'1:0:12':.5,'0:1:12':1,'0:0:11':1},r=volumeLodSeam('0:0:12',id=>readiness[id]);
 assert.deepEqual(r.min,[0,0,3072]);assert.deepEqual(r.low,[0,1,0]);assert.deepEqual(r.high,[.5,0,1]);
 assert.match(volumeLodSeamGLSL(),/smoothstep/);
});
