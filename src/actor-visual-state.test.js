import test from 'node:test';
import assert from 'node:assert/strict';
import {explorerVisualState,safeDirection} from './actor-visual-state.js';
test('stationary aiming cannot feed NaN or a zero vector into the actor painter',()=>{
  const view={lastFacing:{x:0,y:1}};
  for(const vector of [{x:0,y:0},{x:NaN,y:Infinity},{facing:{x:1,y:0}},undefined]){
    const state=explorerVisualState(view,vector,{moving:false,recoil:NaN,mining:undefined,slope:Infinity,time:undefined});
    assert.ok(Math.abs(Math.hypot(state.direction.x,state.direction.y)-1)<1e-9);
    assert.ok(Math.abs(Math.hypot(state.options.moveFacing.x,state.options.moveFacing.y)-1)<1e-9);
    assert.equal(state.options.recoil,0);
    assert.equal(state.options.mining,0);
    assert.equal(state.options.slope,0);
  }
  assert.deepEqual(safeDirection({x:1,y:0}),{x:1,y:0});
  assert.equal(explorerVisualState(view,{x:1,y:1},{recoil:2}).options.recoil,1);
});
