import test from 'node:test';
import assert from 'node:assert/strict';
import {createVolumeCameraFollow,updateVolumeCameraFollow,volumeEntranceCutaway,volumeEntranceApproach} from './volume-camera-follow.js';
import {createPlanetVolume,vadd,vscale,vnorm,planetSurfaceRadius,volumeDepth} from '../shared/simulation/planet-volume.js';
import {raycastVolume} from '../shared/simulation/planet-volume-mesh.js';
test('planet camera has bounded inertial follow, settles and supports exact center',()=>{
 const rig=createVolumeCameraFollow(),up=[0,0,1];assert.deepEqual(updateVolumeCameraFollow(rig,[0,0,3072],up,16,false,false),[0,0,3072]);
 let focus;for(let i=1;i<=180;i++)focus=updateVolumeCameraFollow(rig,[i*3,0,3072],up,16,true,false);
 assert.ok(Math.abs(focus[0]-540)<48);assert.notEqual(focus[0],540);
 for(let i=0;i<120;i++)focus=updateVolumeCameraFollow(rig,[540,0,3072],up,16,false,false);assert.deepEqual(focus,[540,0,3072]);
 assert.deepEqual(updateVolumeCameraFollow(rig,[544,6,3072],up,16,true,true),[544,6,3072]);
 assert.deepEqual(updateVolumeCameraFollow(rig,[1000,0,3072],up,16,true,false),[1000,0,3072]);
});
test('open-to-sky entrance descent keeps the exterior camera until physical cover approaches',()=>{
 const w=createPlanetVolume(7),m=w.mouth,{forward}=m.entry;
 const point=a=>{const n=vnorm(vadd(m.surface,vscale(forward,a))),r=planetSurfaceRadius(w,n),hit=raycastVolume(w,vscale(n,r+60),vscale(n,-1),210);assert.ok(hit);return vadd(hit.point,vscale(n,2));};
 const open=point(60);assert.ok(volumeDepth(w,open)>35);assert.ok(volumeEntranceCutaway(w,open)<.2);
 const middle=m.tunnel[3],hit=raycastVolume(w,middle,vscale(vnorm(middle),-1),150);assert.ok(hit);const inside=vadd(hit.point,vscale(vnorm(hit.point),2));assert.equal(volumeEntranceCutaway(w,inside),1);
});

test('seed 151 mouth anticipates the slope without treating distant surface or rift as a cave',()=>{
 const w=createPlanetVolume(151),m=w.mouth;
 assert.equal(volumeEntranceApproach(w,vadd(m.surface,vscale(m.entry.forward,-250))),0);
 assert.ok(volumeEntranceApproach(w,m.approach)>.05);
 assert.ok(volumeEntranceApproach(w,m.surface)>volumeEntranceApproach(w,m.approach));
 const rift={...m,entry:{forward:m.entry.forward,lengthScale:.66}};assert.ok(Number.isFinite(volumeEntranceApproach({...w,entrances:[],riftFacility:{entrances:[rift]}},rift.surface)));
});
