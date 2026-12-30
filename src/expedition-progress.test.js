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
test('room events survive save/load separately on each depth with safe old-save defaults',()=>{
 const base={expedition:{kills:new Set(),visited:new Set(),levels:loadCaveProgress({kills:[3],visited:[20],depleted:[9]})}};
 selectCaveProgress(base,1);assert.equal(base.expedition.roomEvents.size,0);base.expedition.roomEvents.add('room-1-2');selectCaveProgress(base,2);base.expedition.roomEvents.add('room-2-3');
 const restored=loadCaveProgress({caveLevels:encodeCaveProgress(base.expedition.levels)});assert.deepEqual([...restored[1].roomEvents],['room-1-2']);assert.deepEqual([...restored[2].roomEvents],['room-2-3']);
});
