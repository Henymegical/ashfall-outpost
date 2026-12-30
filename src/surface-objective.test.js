import {test} from 'node:test';import assert from 'node:assert/strict';import {surfaceObjective} from './surface-objective.js';
test('free exploration points to real production when ore arrives, rather than a removed quest',()=>{
 const mouth={x:600,y:800,w:64,h:32},position={x:1120,y:1010},furnace={kind:'furnace',x:1088,y:1088,w:64,h:64},crate={kind:'crate',x:1024,y:1088,w:64,h:32},base={kind:'relay',x:1088,y:832,w:128,h:128};
 const u=[furnace,crate,base],basic={ore:4};
 assert.match(surfaceObjective({bag:basic,units:u,position,mouth}).title,/месторождения/);
 assert.match(surfaceObjective({bag:{hematite:2},units:u,position,mouth}).title,/графит/);
 const task=surfaceObjective({bag:{hematite:2,resonite:1},units:u,position,mouth});assert.match(task.title,/плавке/);assert.deepEqual(task.target,{x:1120,y:1120});
 assert.match(surfaceObjective({bag:{},units:[furnace,{...crate,iron:2},base],position,mouth}).title,/металлы/);
 assert.match(surfaceObjective({bag:{copper:1},units:u,position,mouth}).title,/мастерскую/);
});
