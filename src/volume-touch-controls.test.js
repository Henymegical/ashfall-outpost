import {test} from 'node:test';
import assert from 'node:assert/strict';
import {volumeTouchVector,volumeTouchAxes} from './volume-touch-controls.js';
test('virtual joystick has a deadzone and bounded diagonal',()=>{
 assert.deepEqual(volumeTouchVector(4,5),{x:0,y:0});
 const v=volumeTouchVector(100,-100);assert.ok(Math.abs(Math.hypot(v.x,v.y)-1)<1e-8);assert.ok(v.x>0&&v.y<0);
 assert.deepEqual(volumeTouchVector(24,0),{x:.5,y:0});
});

test('touch movement uses the authoritative discrete axis format',()=>{assert.deepEqual(volumeTouchAxes({x:.9,y:-.7}),{x:1,y:-1});assert.deepEqual(volumeTouchAxes({x:.12,y:.65}),{x:0,y:1});});
