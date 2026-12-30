import test from 'node:test';
import assert from 'node:assert/strict';
import {stepDistance,particleProgress,MAX_WORLD_PARTICLES} from './world-vfx.js';
test('foot particles follow distance rather than camera or frame rate and never fire on teleport',()=>{
 let p={x:0,y:0,distance:0};let count=0;
 for(let x=1;x<=95;x++){const s=stepDistance(p,x,0,true);count+=s.emit;p={x,y:0,distance:s.distance};}
 assert.equal(count,5);assert.deepEqual(stepDistance(p,500,500,true),{distance:0,emit:0});
 assert.deepEqual(stepDistance(p,95,0,false),{distance:0,emit:0});
 assert.ok(MAX_WORLD_PARTICLES<=128);
});
test('world particles fade completely at end of their bounded lifetime',()=>{
 for(const type of ['dust','steam','spark','chip']){assert.equal(particleProgress(500,500,type).alpha,0);assert.ok(particleProgress(250,500,type).alpha>0);}
});
