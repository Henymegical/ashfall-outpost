import test from 'node:test';
import assert from 'node:assert/strict';
import {createVolumeDevCamera,setVolumeDevCamera,devCameraPose,devCameraMovementYaw,dragVolumeDevCamera} from './volume-dev-camera.js';

test('developer orbit starts disabled and resets to exact ordinary camera on exit',()=>{
 const d=createVolumeDevCamera(),yaw=.2,pitch=Math.PI/4;
 assert.deepEqual(devCameraPose(d,yaw,pitch),{yaw,pitch});dragVolumeDevCamera(d,100,100,pitch);assert.deepEqual(devCameraPose(d,yaw,pitch),{yaw,pitch});
 setVolumeDevCamera(d,true);d.dragging=true;dragVolumeDevCamera(d,180,-300,pitch);
 const active=devCameraPose(d,yaw,pitch);assert.notEqual(active.yaw,yaw);assert.equal(devCameraMovementYaw(d,yaw),active.yaw);assert.ok(active.pitch<pitch&&active.pitch>=Math.PI/36);
 dragVolumeDevCamera(d,0,10000,pitch);assert.ok(devCameraPose(d,yaw,pitch).pitch<=Math.PI*17/36);
 setVolumeDevCamera(d,false);assert.deepEqual(devCameraPose(d,yaw,pitch),{yaw,pitch});assert.equal(d.dragging,false);assert.equal(devCameraMovementYaw(d,yaw),yaw);
});
