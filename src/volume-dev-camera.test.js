import test from 'node:test';
import assert from 'node:assert/strict';
import {createVolumeDevCamera,setVolumeDevCamera,devCameraPose,devCameraNear,devCameraMovementYaw,dragVolumeDevCamera} from './volume-dev-camera.js';

test('developer orbit starts disabled and resets to exact ordinary camera on exit',()=>{
 const d=createVolumeDevCamera(),yaw=.2,pitch=Math.PI/4;
 assert.deepEqual(devCameraPose(d,yaw,pitch),{yaw,pitch});dragVolumeDevCamera(d,100,100,pitch);assert.deepEqual(devCameraPose(d,yaw,pitch),{yaw,pitch});
 setVolumeDevCamera(d,true);d.dragging=true;dragVolumeDevCamera(d,180,-300,pitch);
 const active=devCameraPose(d,yaw,pitch);assert.notEqual(active.yaw,yaw);assert.equal(devCameraMovementYaw(d,yaw),active.yaw);assert.ok(active.pitch<pitch&&active.pitch>=Math.PI/36);
 dragVolumeDevCamera(d,0,10000,pitch);assert.ok(devCameraPose(d,yaw,pitch).pitch<=Math.PI*17/36);
 setVolumeDevCamera(d,false);assert.deepEqual(devCameraPose(d,yaw,pitch),{yaw,pitch});assert.equal(d.dragging,false);assert.equal(devCameraMovementYaw(d,yaw),yaw);
});

import {makePlanetCamera,planetTangentBasis,planetScreenRay,projectPlanetPoint} from '../shared/simulation/planet-camera.js';
import {vadd,vsub,vscale,vdot,vnorm} from '../shared/simulation/planet-volume.js';
test('low DEV camera extends the hybrid near plane without changing the ordinary projection or screen ray',()=>{
 const d=createVolumeDevCamera(),position=[0,0,3072],frame=planetTangentBasis(position),pitch=Math.PI/36;
 assert.equal(devCameraNear(d,pitch),3);setVolumeDevCamera(d,true);
 const near=devCameraNear(d,pitch);assert.ok(near<-1500);assert.equal(devCameraNear(d,Math.PI/4),3);assert.equal(devCameraNear(d,pitch,.65),3);
 const normal=makePlanetCamera(position,frame,{pitch,distance:580,perspective:.16}),camera=makePlanetCamera(position,frame,{pitch,distance:580,perspective:.16,near});
 const foreground=vadd(camera.eye,vadd(vscale(camera.view,-250),vscale(camera.up,-80)));
 assert.equal(projectPlanetPoint(normal,foreground),null);const q=projectPlanetPoint(camera,foreground);assert.ok(q);const ray=planetScreenRay(camera,q.x,q.y);assert.ok(vdot(vnorm(vsub(foreground,ray.origin)),ray.direction)>.999999);assert.ok(ray.distanceOffset>1500);
 const normalPoint=vadd(camera.target,vscale(camera.right,40));assert.deepEqual(projectPlanetPoint(camera,normalPoint),projectPlanetPoint(normal,normalPoint));
});
