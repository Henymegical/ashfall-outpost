import test from 'node:test';import assert from 'node:assert/strict';
import {createInteriorCameraRig,interiorAirDistance,makeVolumeInteriorCamera,blendVolumeInteriorCamera,stabilizeVolumeCameraScale,safeVolumeExteriorCamera,safeVolumeInteriorLens,interiorCameraPreference,pickInteriorRock} from './volume-interior-camera.js';
import {planetTangentBasis,projectPlanetPoint,makePlanetCamera,planetScreenRay} from '../shared/simulation/planet-camera.js';
import {createPlanetVolume,naturalMouth,vnorm,vadd,vscale,sampleVolumeDensity,vsub,vlength,vdot,manualVolumeDigPlan,excavateVolume,planetSurfaceRadius} from '../shared/simulation/planet-volume.js';
import {createVolumePlayer,volumeCanOccupy} from '../shared/simulation/planet-volume-player.js';
import {raycastVolume} from '../shared/simulation/planet-volume-mesh.js';

test('actual interior eye contracts before a wall and extends gradually into open air',()=>{
 const position=[0,0,2900],frame=planetTangentBasis(position),actor={position,frame},rig=createInteriorCameraRig(),density=(_w,p)=>p[0]>28?5:-20;
 assert.ok(interiorAirDistance({},[0,0,2915],[1,0,0],100,density)<28);
 const cam=makeVolumeInteriorCamera({},actor,rig,{yaw:Math.PI,pitch:.1,distance:100,density});assert.ok(cam.interior&&cam.perspective===1&&density({},cam.eye)<0);
 const old=rig.distance;const wider=makeVolumeInteriorCamera({},actor,rig,{yaw:Math.PI,pitch:.1,distance:160,revision:1,density:()=>-20});assert.ok(wider.distance>=old&&wider.distance<160);
});
test('real cave camera can orbit in free air with actual physical mineable ceiling direction',()=>{
 const world=createPlanetVolume(7),m=naturalMouth(world),p=m.tunnel[3],hit=raycastVolume(world,p,vscale(vnorm(p),-1),150);assert.ok(hit);
 const actor=createVolumePlayer(world,{position:vadd(hit.point,vscale(vnorm(hit.point),1.2))});assert.ok(volumeCanOccupy(world,actor.position));
 for(let yaw=0;yaw<Math.PI*2;yaw+=Math.PI/2)for(const pitch of [-.35,.2,.7]){
  const cam=makeVolumeInteriorCamera(world,actor,createInteriorCameraRig(),{yaw,pitch,distance:130});assert.ok(sampleVolumeDensity(world,cam.eye)<0,'camera remains in genuine air');assert.ok(cam.distance<=130&&cam.perspective===1);
 }
 const cam=makeVolumeInteriorCamera(world,actor,createInteriorCameraRig(),{yaw:0,pitch:-.42,distance:85});
 const head=vadd(actor.position,vscale(actor.frame.up,16)),roof=raycastVolume(world,head,actor.frame.up,78);
 if(roof){const q=projectPlanetPoint(cam,roof.point);if(q&&q.x>=0&&q.x<=cam.width&&q.y>=0&&q.y<=cam.height){const target=pickInteriorRock(world,actor,cam,q);assert.ok(target&&vlength(vsub(target.point,roof.point))<12);}}
});

test('upward view rotates sight without putting the eye below the player',()=>{
 const position=[0,0,2900],frame=planetTangentBasis(position),actor={position,frame},rig=createInteriorCameraRig();
 const density=(_w,p)=>p[2]<2911?8:-25;
 const normal=makeVolumeInteriorCamera({},actor,rig,{pitch:Math.PI/9,distance:85,density});
 const up=makeVolumeInteriorCamera({},actor,rig,{pitch:-.65,distance:85,density});
 assert.deepEqual(up.eye,normal.eye);
 assert.ok(vdot(up.view,frame.up)>.5);
 assert.ok(density({},up.eye)<0&&up.distance>80);
});

test('mouth handover uses a continuous optical blend but never passes through a roof',()=>{
 const position=[0,0,2900],frame=planetTangentBasis(position),actor={position,frame};
 const outer=makePlanetCamera(position,frame,{pitch:.8,distance:580,perspective:.16});
 const inner=makeVolumeInteriorCamera({},actor,createInteriorCameraRig(),{pitch:.52,distance:100,density:()=>-20});
 const a=blendVolumeInteriorCamera({},outer,inner,.4,()=>-20),b=blendVolumeInteriorCamera({},outer,inner,.6,()=>-20);
 assert.ok(a.distance<outer.distance&&a.distance>b.distance&&b.distance>inner.distance);
 assert.ok(a.perspective>.16&&a.perspective<b.perspective&&b.perspective<1);
 const density=(_w,p)=>p[2]>2980&&p[2]<3200?10:-20;
 const safe=blendVolumeInteriorCamera({},outer,inner,.4,density);
 assert.ok(density({},safe.eye)<0&&safe.distance<230);
});

test('interior is the default, with a retained explicit comparison preference',()=>{
 assert.equal(interiorCameraPreference(),true);
 assert.equal(interiorCameraPreference('', 'cut'),false);
 assert.equal(interiorCameraPreference('?caveCamera=interior','cut'),true);
 assert.equal(interiorCameraPreference('?caveCamera=cut','interior'),false);
});

test('actual cursor selects and excavates a naturally generated downward-facing roof',()=>{
 const world=createPlanetVolume(7),position=[550.063196543957,207.77864858297133,2869.7546241781397],frame=planetTangentBasis(position,[.9822120720756466,-.013559964081331125,-.18728473734658166]),actor={position,frame};
 assert.ok(volumeCanOccupy(world,position));
 const cam=makeVolumeInteriorCamera(world,actor,createInteriorCameraRig(),{pitch:-.550934,yaw:-Math.PI/6,distance:120});
 const hit=pickInteriorRock(world,actor,cam,{x:655,y:570});
 assert.ok(hit?.reachable&&vdot(hit.normal,frame.up)<-.5,'true roof is inside mining reach by both rays');
 const plan=manualVolumeDigPlan(world,hit),result=excavateVolume(world,plan.center,plan.radius,{player:actor.position});
 assert.equal(result.error,null);assert.ok(result.changed>0&&result.dirty.length>0&&world.edits.size>0);
});

test('camera lens keeps the real actor plane scale at a fixed zoom, no avatar-only resize',()=>{
 const position=[0,0,2900],frame=planetTangentBasis(position),actor={position,frame},outer=makePlanetCamera(position,frame,{distance:580,pitch:.8,perspective:.16,zoom:1.6});const target=outer.scale/outer.distance;
 for(const limit of [24,55,115,180])for(const amount of [0,.15,.4,.7,1]){
  const density=(_w,p)=>p[0]>limit?5:-20,inner=makeVolumeInteriorCamera({},actor,createInteriorCameraRig(),{yaw:Math.PI,pitch:.45,distance:120,density}),camera=stabilizeVolumeCameraScale(blendVolumeInteriorCamera({},outer,inner,amount,density),position,target);const q=projectPlanetPoint(camera,position);assert.ok(q);assert.ok(Math.abs(q.scale-target)<1e-10);const other=projectPlanetPoint(camera,vadd(position,vscale(camera.right,18)));assert.ok(Math.abs(Math.hypot(other.x-q.x,other.y-q.y)-18*target)<1e-8);
 }
});

test('grazing camera at owner seed excavations keeps eye and near-plane rays in air with positive clipping and equal physical scale',()=>{
 const w=createPlanetVolume(117167442),n=vnorm([-.15,-.06,1]),r=planetSurfaceRadius(w,n);for(const d of [0,26,48])assert.ok(excavateVolume(w,vscale(n,r-d),38).changed>0);const hit=raycastVolume(w,vscale(n,r+60),vscale(n,-1),250),position=vadd(hit.point,vscale(n,2)),frame=planetTangentBasis(position);
 for(const yaw of [-Math.PI,-Math.PI/2,0,Math.PI/2,Math.PI]){const original=makePlanetCamera(position,frame,{yaw,distance:580,pitch:Math.PI/36,perspective:.16,near:-1600});const wanted=original.scale/original.distance,cam=safeVolumeExteriorCamera(w,original,position,wanted);assert.equal(cam.near,3);assert.ok(cam.exteriorClear);assert.ok(sampleVolumeDensity(w,cam.eye)<0);assert.ok(Math.abs(projectPlanetPoint(cam,position).scale-wanted)<1e-10);for(const x of [0,cam.width/2,cam.width])for(const y of [0,cam.height/2,cam.height]){const ray=planetScreenRay(cam,x,y),p=vadd(ray.origin,vscale(ray.direction,cam.near/Math.max(.001,vdot(ray.direction,cam.view))));assert.ok(sampleVolumeDensity(w,p)<0);}}
});

test('in a real tight owner cave the wide stabilized lens cannot put near-plane corners inside the wall',()=>{
 const w=createPlanetVolume(117167442),position=[457.04320539103935,200.4693071091086,2934.421319746363],actor=createVolumePlayer(w,{position}),inner=makeVolumeInteriorCamera(w,actor,createInteriorCameraRig(),{yaw:-Math.PI/6,pitch:Math.PI*2/9,distance:120}),fixed=stabilizeVolumeCameraScale(inner,position,1.3248152599801144),c=safeVolumeInteriorLens(w,fixed,position,1.3248152599801144);
 assert.ok(inner.distance<10&&c.interiorNearClear&&c.near>0);assert.ok(Math.abs(projectPlanetPoint(c,position).scale-1.3248152599801144)<1e-10);
 for(const x of [0,c.width/2,c.width])for(const y of [0,c.height/2,c.height]){const r=planetScreenRay(c,x,y),p=vadd(r.origin,vscale(r.direction,c.near/Math.max(.001,vdot(r.direction,c.view))));assert.ok(sampleVolumeDensity(w,p)<0);}
});

test('real near-wall player camera chooses the nearest useful open shoulder without resizing the world',()=>{
 const w=createPlanetVolume(117167442),position=[457.04320539103935,200.4693071091086,2934.421319746363],actor=createVolumePlayer(w,{position}),rig=createInteriorCameraRig(),opts={yaw:-Math.PI/6,pitch:Math.PI*2/9,distance:120},bad=makeVolumeInteriorCamera(w,actor,createInteriorCameraRig(),opts),good=makeVolumeInteriorCamera(w,actor,rig,{...opts,avoidTight:true});
 assert.ok(bad.distance<10&&good.distance>45&&Math.abs(good.shoulderOffset)<=Math.PI/2);
 assert.ok(sampleVolumeDensity(w,good.eye)<0);
 const fixed=stabilizeVolumeCameraScale(good,position,1.3248152599801144);assert.ok(Math.abs(projectPlanetPoint(fixed,position).scale-1.3248152599801144)<1e-10);
 const again=makeVolumeInteriorCamera(w,actor,rig,{...opts,avoidTight:true});assert.equal(again.shoulderOffset,good.shoulderOffset);
});

test('real legal wall-hugging capsule with a nearly obstructed torso finds free camera air at a nearby body height and lower eye pitch',()=>{
 const w=createPlanetVolume(117167442),position=[578.5686358361851,209.71534359738536,2886.8747481405444],actor=createVolumePlayer(w,{position});assert.ok(volumeCanOccupy(w,position));
 for(let yaw=0;yaw<Math.PI*2;yaw+=Math.PI/6){const c=makeVolumeInteriorCamera(w,actor,createInteriorCameraRig(),{yaw,pitch:1,distance:120,avoidTight:true});assert.ok(c.distance>30,'usable physical view even against this wall');const fixed=safeVolumeInteriorLens(w,stabilizeVolumeCameraScale(c,position,1.3248152599801144),position,1.3248152599801144);assert.ok(fixed.interiorNearClear&&sampleVolumeDensity(w,fixed.eye)<0);assert.ok(Math.abs(projectPlanetPoint(fixed,position).scale-1.3248152599801144)<1e-10);}
});

test('one-pixel pitch step in a wide zoomed-out shallow owner pit cannot quantize the exterior lens',()=>{
 const w=createPlanetVolume(117167442),n=vnorm([-.05441568665687031,-.007403378811091902,.9984909228570086]),r=planetSurfaceRadius(w,n);assert.ok(excavateVolume(w,vscale(n,r-5),28).changed>0);const h=raycastVolume(w,vscale(n,r+60),vscale(n,-1),140),p=vadd(h.point,vscale(n,2)),f=planetTangentBasis(p),yaw=5.497787143782138;
 const cam=pitch=>{const b=makePlanetCamera(p,f,{yaw,distance:580,pitch,perspective:.16,zoom:.5,width:1920,height:800});return safeVolumeExteriorCamera(w,b,p,b.scale/b.distance);};
 const a=cam(.392),b=cam(.396);assert.ok(a.exteriorClear&&b.exteriorClear);assert.ok(Math.abs(a.perspective-b.perspective)<.012);assert.ok(vlength(vsub(a.eye,b.eye))<4);
 const jumps=[];for(let x=-1000;x<=1000;x+=100)for(let y=-1000;y<=1000;y+=100){const k=vnorm(vadd(p,vadd(vscale(f.right,x),vscale(f.forward,y)))),land=vscale(k,planetSurfaceRadius(w,k)+20),u=projectPlanetPoint(a,land),v=projectPlanetPoint(b,land);if(u&&v&&[u,v].every(q=>q.x>0&&q.x<1920&&q.y>0&&q.y<800))jumps.push(Math.hypot(u.x-v.x,u.y-v.y));}assert.ok(jumps.length>100);assert.ok(Math.max(...jumps)<18,'formerly 271 px at the same one-pixel input');
});

import {createVolumeClearanceSampler,volumeGuaranteedAirRadius,applyVolumeEdits,VOLUME_VOXEL} from '../shared/simulation/planet-volume.js';
test('conservative sky shortcut preserves the exact exterior camera throughout owner-style horizon sweeps',()=>{
 const w=createPlanetVolume(512),n=vnorm([-.11,.07,1]),r=planetSurfaceRadius(w,n),p=vscale(n,r-12),frame=planetTangentBasis(p);excavateVolume(w,p,42);
 // High player-modified terrain must extend the shortcut bound, never be ignored.
 const original=volumeGuaranteedAirRadius(w),node=[200,200,0],point=node.map(v=>v*VOLUME_VOXEL);applyVolumeEdits(w,[[node.join(':'),512,99999]]);assert.ok(volumeGuaranteedAirRadius(w)>original);const fast=createVolumeClearanceSampler(w);assert.equal(fast(point),sampleVolumeDensity(w,point));assert.ok(fast([6000,0,0])< -4);
 const exact=(world,at)=>sampleVolumeDensity(world,at);
 for(let i=0;i<72;i++){const base=makePlanetCamera(p,frame,{yaw:i*Math.PI/18,pitch:.055+1.4*(i%12)/11,distance:580,perspective:.16,zoom:.8,width:1920,height:1080});assert.deepEqual(safeVolumeExteriorCamera(w,base,p,1.324815),safeVolumeExteriorCamera(w,base,p,1.324815,exact));}
});
