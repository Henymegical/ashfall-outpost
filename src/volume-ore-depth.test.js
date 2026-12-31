import test from 'node:test';
import assert from 'node:assert/strict';
import {createVolumeOreDepthPacket} from './volume-ore-depth.js';
test('ore depth packet preserves physical triangle positions and excludes fading ore',()=>{
 const build=createVolumeOreDepthPacket(),a=new Float32Array([1,2,3,1,1,1,4,5,6,0,1,0,7,8,9,0,0,1]),b=new Float32Array([10,11,12,1,1,1,13,14,15,0,1,0,16,17,18,0,0,1]);
 const one=build([{vertices:a,opacity:1},{vertices:b,opacity:.8}]);assert.deepEqual([...one.positions],[1,2,3,4,5,6,7,8,9]);
 assert.equal(build([{vertices:a,opacity:1},{vertices:b,opacity:.99}]).positions,one.positions);
 const both=build([{vertices:a,opacity:1},{vertices:b,opacity:1}]);assert.notEqual(both.positions,one.positions);assert.equal(both.revision,one.revision+1);
 assert.equal(build([{vertices:b,opacity:1},{vertices:a,opacity:1}]).positions,both.positions);
 assert.deepEqual([...both.positions],[1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18]);
 assert.deepEqual([...build([]).positions],[]);assert.equal(build([]).revision,both.revision+1);
});
