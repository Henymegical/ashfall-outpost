import {test} from 'node:test';
import assert from 'node:assert/strict';
import {MATERIALS} from './materials.js';
test('the industrial material catalogue has one visible family per key, with no duplicate or hidden resources',async()=>{
 const {MATERIAL_GROUPS}=await import('./materials.js'),keys=MATERIAL_GROUPS.flatMap(g=>g.keys);
 assert.equal(keys.length,new Set(keys).size);assert.deepEqual([...keys].sort(),Object.keys(MATERIALS).sort());
});
