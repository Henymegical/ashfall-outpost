import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loadCaveProgress,encodeCaveProgress,selectCaveProgress} from './expedition-progress.js';
test('level progress keeps old saves, then independently persists map, veins and creatures',()=>{
 const base={expedition:{kills:new Set(),visited:new Set(),levels:loadCaveProgress({kills:[3],visited:[20],depleted:[9]})}};
 selectCaveProgress(base,1);assert.ok(base.expedition.kills.has(3));assert.ok(base.depletedCaveVeins.has(9));
 selectCaveProgress(base,2);assert.equal(base.expedition.kills.size,0);base.expedition.kills.add(7);base.depletedCaveVeins.add(11);
 selectCaveProgress(base,1);assert.ok(base.expedition.kills.has(3));assert.ok(!base.expedition.kills.has(7));
 const loaded=loadCaveProgress({caveLevels:encodeCaveProgress(base.expedition.levels)});assert.ok(loaded[2].kills.has(7)&&loaded[2].depleted.has(11));assert.ok(loaded[1].depleted.has(9));
});
