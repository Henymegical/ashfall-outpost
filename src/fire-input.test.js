import test from 'node:test';
import assert from 'node:assert/strict';
import {isPrimaryPress,isSecondaryPress,shotPose} from './fire-input.js';
test('only actual primary button presses are shot commands, not other buttons while held',()=>{
  assert.equal(isPrimaryPress({button:0}),true);
  assert.equal(isPrimaryPress({button:2,leftButtonDown:()=>true}),false);
  assert.equal(isPrimaryPress({button:1,leftButtonDown:()=>true}),false);
  assert.equal(isPrimaryPress({event:{button:0}}),true);
  assert.equal(isSecondaryPress({button:2}),true);
});
test('shot pose uses actual shot direction independently of locomotion until cooldown',()=>{
  const move={x:1,y:0},shot={x:0,y:-1};
  assert.deepEqual(shotPose(move,shot,1000,1000,380),{aiming:true,facing:shot,recoil:1});
  assert.deepEqual(shotPose(move,shot,1200,1000,380),{aiming:true,facing:shot,recoil:0});
  assert.deepEqual(shotPose(move,shot,1380,1000,380),{aiming:false,facing:move,recoil:0});
  assert.equal(shotPose(move,shot,1010,1000,380,true).aiming,false);
});
