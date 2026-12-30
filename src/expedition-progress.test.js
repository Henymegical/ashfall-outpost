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

import {migrateCaveProgress} from './expedition-progress.js';
import {surveyCave,remapLegacyCaveId,CAVE_PADDING,CAVE_GEOMETRY_VERSION} from '../shared/simulation/cave-layout.js';
test('larger rock envelope migrates exact old tile IDs once without changing kills or chamber claims',()=>{
 const raw={caveLevels:{1:{kills:[3,7],visited:[36*4+5,36*22+4],depleted:[36*5+4],roomEvents:['pool-1'],trialReady:[]}}};
 const levels=loadCaveProgress(raw),p=levels[1],layout=surveyCave(1,10000),old=p.depleted;
 assert.equal(layout.padding,CAVE_PADDING);assert.equal(layout.grid[0].length,36+CAVE_PADDING*2);
 assert.ok(migrateCaveProgress(p,layout));assert.equal(p.depleted,old);assert.deepEqual([...p.depleted],[remapLegacyCaveId(36*5+4)]);assert.deepEqual([...p.kills],[3,7]);assert.deepEqual([...p.roomEvents],['pool-1']);
 assert.equal(p.geometryVersion,CAVE_GEOMETRY_VERSION);assert.equal(migrateCaveProgress(p,layout),false);
 const restored=loadCaveProgress({caveLevels:encodeCaveProgress(levels)})[1];assert.equal(migrateCaveProgress(restored,layout),false);assert.deepEqual([...restored.depleted],[...p.depleted]);
});
test('deep excavation and room state persist lazily without changing earlier saved floors',()=>{
 const original={expedition:{kills:new Set(),visited:new Set(),levels:loadCaveProgress({depleted:[9]})}};
 const deep=selectCaveProgress(original,17);deep.geometryVersion=2;deep.depleted.add(1234);deep.roomEvents.add('room-17-2');deep.kills.add(7);
 const restored=loadCaveProgress({caveLevels:encodeCaveProgress(original.expedition.levels)});
 assert.deepEqual(Object.keys(restored),['1','17']);assert.ok(restored[1].depleted.has(9));assert.ok(restored[17].depleted.has(1234));assert.ok(restored[17].roomEvents.has('room-17-2'));assert.ok(restored[17].kills.has(7));
});
test('cable nodes and portable probe cargo/target persist with independent deep progress',()=>{
 const base={expedition:{kills:new Set(),visited:new Set(),levels:loadCaveProgress({})}},progress=selectCaveProgress(base,4);
 progress.geometryVersion=2;progress.industry.nodes.push({id:'cable:1',x:320,y:400});progress.industry.probes.push({id:'probe:2',x:350,y:400,targetId:123,faceX:355,faceY:400,elapsed:2300,completed:false,cargo:{hematite:2}});progress.industry.nextId=2;
 const again=loadCaveProgress({caveLevels:encodeCaveProgress(base.expedition.levels)});
 assert.equal(again[4].industry.nodes.length,1);assert.equal(again[4].industry.probes[0].targetId,123);assert.equal(again[4].industry.probes[0].elapsed,2300);assert.equal(again[4].industry.probes[0].cargo.hematite,2);assert.equal(again[1].industry.probes.length,0);
});
