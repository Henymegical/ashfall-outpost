import test from 'node:test';import assert from 'node:assert/strict';
import {makeVolumePhysicalDollyCamera} from './volume-physical-dolly-camera.js';import {planetTangentBasis,projectPlanetPoint} from '../shared/simulation/planet-camera.js';import {vdot,vsub,vlength} from '../shared/simulation/planet-volume.js';
test('physical dolly keeps the requested perspective view, protects the eye and compensates an unavoidable hard retraction',()=>{const p=[0,0,2900],a={position:p,frame:planetTangentBasis(p)},rig={},opts={yaw:.4,pitch:.6,distance:230,pixelsPerUnit:1.324815};const clear=makeVolumePhysicalDollyCamera({},a,rig,{...opts,density:()=>-20}),blocked=makeVolumePhysicalDollyCamera({},a,rig,{...opts,density:(_w,p)=>vlength(vsub(p,[0,0,2915]))>22?10:-20});assert.equal(blocked.yaw,clear.yaw);assert.equal(blocked.pitch,clear.pitch);assert.ok(vdot(clear.view,blocked.view)>.999999);assert.ok(blocked.scale<=clear.scale&&blocked.fov<=125.001,'the whole optical lens may widen within a bounded field of view');assert.ok(blocked.distance<30&&blocked.distance>0&&blocked.perspective===1&&blocked.localAperture===null);assert.ok(projectPlanetPoint(blocked,a.position).scale>projectPlanetPoint(clear,a.position).scale);const recover=makeVolumePhysicalDollyCamera({},a,rig,{...opts,density:()=>-20});assert.ok(recover.distance>blocked.distance&&recover.distance<clear.distance);});

import {createPlanetVolume,vadd,vscale,vnorm,volumeDepth,sampleVolumeDensity,planetSurfaceRadius,excavateVolume} from '../shared/simulation/planet-volume.js';
import {createVolumePlayer,stepVolumePlayer,volumeCanOccupy} from '../shared/simulation/planet-volume-player.js';
test('an actually excavated narrow bent tunnel can be walked both ways with no involuntary camera turn or sudden 170m retraction',()=>{
 const w=createPlanetVolume(512),n=vnorm([.35,-.3,1]),start=vscale(n,planetSurfaceRadius(w,n)),f=planetTangentBasis(start),path=[];
 for(let i=0;i<17;i++){const along=i<9?i*14:112+(i-8)*6,side=i<9?0:(i-8)*12,normal=vnorm(vadd(start,vadd(vscale(f.forward,along),vscale(f.right,side)))),depth=Math.min(62,i*7),r=planetSurfaceRadius(w,normal);path.push(vscale(normal,r-depth));assert.equal(excavateVolume(w,path.at(-1),30).error,null);}
 const before=vnorm(vadd(start,vscale(f.forward,-46)));for(const oyaw of [.4,1.9,-1.2,3.14]){const a=createVolumePlayer(w,{position:vscale(before,planetSurfaceRadius(w,before)+1)}),rig={},pitch=.65;let steps=0,deepest=0,minDist=Infinity,prev=null,minDot=1,maxJump=0;
 function tick(move){const pre=[...a.position];stepVolumePlayer(w,a,move,50);steps++;deepest=Math.max(deepest,volumeDepth(w,a.position));if(volumeDepth(w,a.position)>35){let c=makeVolumePhysicalDollyCamera(w,a,rig,{yaw:oyaw,pitch,distance:230,dt:50});assert.equal(c.yaw,oyaw);assert.equal(c.pitch,pitch);assert.ok(Number.isFinite(c.distance));assert.ok(sampleVolumeDensity(w,c.eye)<0,'real eye never enters solid rock');minDist=Math.min(c.distance,minDist);if(prev){minDot=Math.min(minDot,vdot(prev.view,c.view));maxJump=Math.max(maxJump,vlength(vsub(prev.eye,c.eye)));}prev=c;}else{prev=null;rig.dollyLastPosition=[...a.position];rig.dollyDistance=null;}return vlength(vsub(a.position,pre));}
 function walk(goal,tol=10){let stalled=0;for(let i=0;i<420;i++){const d=vsub(goal,a.position),flat=vsub(d,vscale(a.frame.up,vdot(d,a.frame.up))),distance=vlength(flat);if(distance<tol){tick({x:0,y:0,yaw:0});return true;}const dir=vnorm(flat),yaw=Math.atan2(-vdot(dir,a.frame.right),vdot(dir,a.frame.forward));const offset=stalled>=14?(Math.floor(stalled/10)%2?1:-1)*.52:0,jump=a.grounded&&stalled>=9&&stalled%10===9;const moved=tick({x:0,y:1,yaw:yaw+offset,jump});if(moved<1)stalled++;else stalled=Math.max(0,stalled-1);if(stalled>50)break;}return false;}
 for(let q of [...path,...path.slice().reverse(),vscale(before,planetSurfaceRadius(w,before)+1)])assert.ok(walk(q),'legal physical route through excavation');
 assert.ok(deepest>75&&volumeDepth(w,a.position)<20&&volumeCanOccupy(w,a.position));assert.ok(steps>100&&minDist<22&&minDot>.999&&maxJump<80,JSON.stringify({oyaw,steps,minDist,minDot,maxJump}));}
});

import {raycastVolume} from '../shared/simulation/planet-volume-mesh.js';
import {safeVolumeInteriorLens} from './volume-interior-camera.js';
test('the physical eye and look ray agree at every allowed cave pitch on genuine supported floor positions',()=>{
 let samples=0,frames=0,maxOffset=0;
 for(const seed of [7,512,117167442]){const w=createPlanetVolume(seed);for(const q of [...w.mouth.tunnel,...w.mouth.branches.flatMap(b=>b.path)]){
  const n=vnorm(q),hit=raycastVolume(w,vadd(q,vscale(n,10)),vscale(n,-1),140);if(!hit)continue;const pos=vadd(hit.point,vscale(n,1.2));if(!volumeCanOccupy(w,pos)||volumeDepth(w,pos)<35)continue;
  const a=createVolumePlayer(w,{position:pos});samples++;
  for(const yaw of [0,.9,2,3.14,-1.7]){const rig={};for(let k=0;k<=27;k++){
   const pitch=-.88+k*.075,c=makeVolumePhysicalDollyCamera(w,a,rig,{yaw,pitch,distance:230,dt:50});frames++;
   assert.equal(c.eyePitch,c.pitch);assert.ok(sampleVolumeDensity(w,c.eye)<0,'actual eye remains in air');
   const anchor=vadd(a.position,vscale(a.frame.up,rig.dollyAnchorHeight??15)),projected=projectPlanetPoint(c,anchor);assert.ok(projected,'body anchor stays in front of camera');assert.ok(vlength(vsub(anchor,c.target))<1e-8);
   if(k%4===0)assert.ok(safeVolumeInteriorLens(w,c,a.position,projected.scale).interiorNearClear,'near-plane corners remain in real air');
   maxOffset=Math.max(maxOffset,Math.hypot(projected.x-c.width/2,projected.y-c.height/2));assert.ok(maxOffset<.001,'body anchor remains central at extreme look angles');
  }}
 }}
 assert.ok(samples>=50&&frames>=7000);console.log('CAVE_ORBIT_ANCHOR',JSON.stringify({samples,frames,maxOffset}));
});
