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

import {advanceVolumeFreeCamera,resetVolumeFreeCamera} from './volume-dev-camera.js';
test('normal free camera starts usable at the established angle, smooth orbit and movement share the visible yaw, reset eases to ordinary',()=>{
 const d=createVolumeDevCamera({normal:true}),yaw=.2,pitch=Math.PI/4;assert.equal(d.enabled,true);assert.deepEqual(devCameraPose(d,yaw,pitch),{yaw,pitch});
 d.dragging=true;dragVolumeDevCamera(d,180,-180,pitch);assert.notEqual(d.targetYaw,0);assert.equal(d.yawOffset,0);
 advanceVolumeFreeCamera(d,16);assert.ok(Math.abs(d.yawOffset)>0&&Math.abs(d.yawOffset)<Math.abs(d.targetYaw));assert.equal(devCameraMovementYaw(d,yaw),devCameraPose(d,yaw,pitch).yaw);
 for(let i=0;i<80;i++)advanceVolumeFreeCamera(d,16);assert.ok(devCameraPose(d,yaw,pitch).pitch<.3);
 resetVolumeFreeCamera(d);assert.equal(d.enabled,true);for(let i=0;i<80;i++)advanceVolumeFreeCamera(d,16);assert.deepEqual(devCameraPose(d,yaw,pitch),{yaw,pitch});
});

 test('normal cave camera raises its usable minimum continuously and restores the requested surface angle',()=>{const d=createVolumeDevCamera({normal:true});d.yawOffset=.3;d.pitchOffset=-1;const a=devCameraPose(d,0,Math.PI/4,0),b=devCameraPose(d,0,Math.PI/4+.12,.5),c=devCameraPose(d,0,Math.PI/3,1);assert.ok(a.pitch<b.pitch&&b.pitch<c.pitch);assert.ok(Math.abs(c.pitch-2*Math.PI/9)<1e-8);assert.equal(c.yaw,.3);assert.equal(devCameraPose(d,0,Math.PI/4,0).pitch,a.pitch);});
