import test from 'node:test';
import assert from 'node:assert/strict';
import {createVolumeCameraFollow,updateVolumeCameraFollow,volumeEntranceCutaway,volumeEntranceApproach,volumeOverheadRock} from './volume-camera-follow.js';
import {createPlanetVolume,vadd,vscale,vnorm,planetSurfaceRadius,volumeDepth,excavateVolume} from '../shared/simulation/planet-volume.js';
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

test('owner seed 117167442: actual manually excavated open pits at shallow and deep positions remain exterior',()=>{
 const w=createPlanetVolume(117167442);for(const [n,levels,r] of [[vnorm([-.11,.07,1]),[6],42],[vnorm([-.15,-.06,1]),[0,26,48],38]]){const surface=planetSurfaceRadius(w,n);for(const d of levels)assert.ok(excavateVolume(w,vscale(n,surface-d),r).changed>0);const hit=raycastVolume(w,vscale(n,surface+60),vscale(n,-1),220),feet=vadd(hit.point,vscale(n,2));assert.ok(volumeDepth(w,feet)>22);assert.equal(volumeOverheadRock(w,feet),0);assert.equal(volumeEntranceCutaway(w,feet),0);assert.equal(volumeEntranceApproach(w,feet),0);}
});

test('brief lip crossings cannot toggle physical cave lens; genuine roof and exit do',async()=>{
 const {advanceVolumeCaveLens}=await import('./volume-camera-follow.js');const rig={covered:false,pending:0};
 for(let i=0;i<12;i++){for(let j=0;j<10;j++)assert.equal(advanceVolumeCaveLens(rig,.6,16,63),0);for(let j=0;j<6;j++)assert.equal(advanceVolumeCaveLens(rig,0,16,63),0);}
 for(let j=0;j<30;j++)advanceVolumeCaveLens(rig,.7,16,63);assert.equal(rig.covered,true);
 for(let j=0;j<8;j++)assert.ok(advanceVolumeCaveLens(rig,0,16,63)>0);for(let j=0;j<22;j++)advanceVolumeCaveLens(rig,0,16,63);assert.equal(rig.covered,false);
});
