import test from 'node:test';
import assert from 'node:assert/strict';
import {createVolumeCameraFollow,updateVolumeCameraFollow} from './volume-camera-follow.js';
test('planet camera has bounded inertial follow, settles and supports exact center',()=>{
 const rig=createVolumeCameraFollow(),up=[0,0,1];assert.deepEqual(updateVolumeCameraFollow(rig,[0,0,3072],up,16,false,false),[0,0,3072]);
 let focus;for(let i=1;i<=180;i++)focus=updateVolumeCameraFollow(rig,[i*3,0,3072],up,16,true,false);
 assert.ok(Math.abs(focus[0]-540)<48);assert.notEqual(focus[0],540);
 for(let i=0;i<120;i++)focus=updateVolumeCameraFollow(rig,[540,0,3072],up,16,false,false);assert.deepEqual(focus,[540,0,3072]);
 assert.deepEqual(updateVolumeCameraFollow(rig,[544,6,3072],up,16,true,true),[544,6,3072]);
 assert.deepEqual(updateVolumeCameraFollow(rig,[1000,0,3072],up,16,true,false),[1000,0,3072]);
});
