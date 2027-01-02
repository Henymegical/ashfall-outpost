import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlanetVolume,vnorm,vlength,vsub,vscale,planetSurfaceRadius} from '../shared/simulation/planet-volume.js';
import {createVolumePlayer} from '../shared/simulation/planet-volume-player.js';
import {makeVolumeInteriorCamera,createInteriorCameraRig,stabilizeVolumeCameraScale,safeVolumeInteriorLens,safeVolumeExteriorCamera} from './volume-interior-camera.js';
import {makePlanetCamera,planetTangentBasis,projectPlanetPoint} from '../shared/simulation/planet-camera.js';
import {volumeCaveDecorCandidates} from './volume-cave-decor.js';
import {caveDecorPhysicalVisible,createCaveDecorVisibility} from './volume-cave-decor-visibility.js';
test('real hidden mushrooms and fans behind separate cave walls are rejected even when their billboard contact would overlap the wall',()=>{
 const world=createPlanetVolume(117167442),p=[578.5686358361851,209.71534359738536,2886.8747481405444],actor=createVolumePlayer(world,{position:p}),list=volumeCaveDecorCandidates(world,p);
 function camera(yaw){const c=makeVolumeInteriorCamera(world,actor,createInteriorCameraRig(),{yaw,pitch:.7,distance:120,avoidTight:true});return safeVolumeInteriorLens(world,stabilizeVolumeCameraScale(c,p,1.324815),p,1.324815);}
 const c=camera(4.974188368183839),hidden=list.find(d=>d.id==='mouth:0:arch:5:2');assert.ok(hidden&&hidden.type==='fan');assert.equal(caveDecorPhysicalVisible(world,c,hidden),false);
 const clear=list.filter(d=>vlength(vsub(p,d.point))<190&&caveDecorPhysicalVisible(world,c,d));assert.ok(clear.length>0);
 const cache=createCaveDecorVisibility(world,{maxChecks:2});cache.begin(c,0,0);assert.equal(cache.visible(hidden),false);assert.equal(cache.visible(clear[0]),true);assert.equal(cache.metrics.sampled,2);
 cache.begin(c,0,40);assert.equal(cache.visible(hidden),false);assert.equal(cache.visible(clear[0]),true);assert.equal(cache.metrics.sampled,0,'stationary camera reuses its limited ray budget');
});


test('owner seed exterior horizon rejects buried fungi while the actual open cave mouth retains visible flora',()=>{
 const world=createPlanetVolume(117167442),normal=vnorm([.18,.07,1]),pos=vscale(normal,planetSurfaceRadius(world,normal)+3),frame=planetTangentBasis(pos),base=makePlanetCamera(pos,frame,{yaw:0,pitch:.10,distance:580,width:1280,height:800,perspective:.16}),camera=safeVolumeExteriorCamera(world,base,pos,base.scale/base.distance),list=volumeCaveDecorCandidates(world,pos).filter(p=>{const q=projectPlanetPoint(camera,p.point);return q&&q.x>0&&q.x<1280&&q.y>0&&q.y<800;});
 const hidden=list.find(p=>p.type==='fungi'&&!caveDecorPhysicalVisible(world,camera,p)),clear=list.find(p=>caveDecorPhysicalVisible(world,camera,p));assert.ok(hidden&&clear);
 const cache=createCaveDecorVisibility(world);cache.begin(camera,0,0);assert.equal(cache.visible(hidden),false,'no exterior bypass through roof');assert.equal(cache.visible(clear),true,'real mouth not erased');assert.equal(cache.visible(hidden,true),true,'explicit prepared connected cutaway remains intentional');
});

test('a four-thousandth optical blend change can hide a real fungus even without moving the eye: never reuse old visible LOS',()=>{
 const world=createPlanetVolume(1313),normal=vnorm([.09,.05,1]),pos=vscale(normal,planetSurfaceRadius(world,normal)+3),frame=planetTangentBasis(pos),base=makePlanetCamera(pos,frame,{yaw:3.6,pitch:.9,distance:580,width:1280,height:800,perspective:.16}),camera=safeVolumeExteriorCamera(world,base,pos,base.scale/base.distance),list=volumeCaveDecorCandidates(world,pos),fungus=list.find(p=>p.id==='mouth:0:arch:3:1'),next={...camera,perspective:.164};assert.ok(fungus?.type==='fungi');assert.equal(camera.perspective,.16);assert.equal(caveDecorPhysicalVisible(world,camera,fungus),true);assert.equal(caveDecorPhysicalVisible(world,next,fungus),false);
 const cache=createCaveDecorVisibility(world,{maxChecks:1});cache.begin(camera,0,0);assert.equal(cache.visible(fungus),true);cache.begin(camera,0,16);assert.equal(cache.visible(fungus),true);assert.equal(cache.metrics.sampled,0,'stationary optical input still cached');cache.begin(next,0,32);assert.equal(cache.visible(fungus),false);assert.equal(cache.metrics.sampled,1);
 // The budget fallback cannot bring old art back after the lens moves.
 cache.begin(camera,0,48);assert.equal(cache.visible(fungus),true);cache.begin(next,0,64);const other=list.find(p=>p!==fungus);cache.visible(other);assert.equal(cache.visible(fungus),false);assert.equal(cache.metrics.limited,1);
});

test('real lens transition keeps the physical mushroom visibility result in sync throughout repeated tilt',()=>{
 let stale=0,stalePositive=0,frames=0;for(const fixture of [{seed:1313,n:[.09,.05,1],yaw:3.6,pitch:.9,id:'mouth:0:arch:3:1',target:.20},{seed:117167442,n:[.18,.07,1],yaw:0,pitch:.10,id:'mouth:0:branch:loop:wall:1:0',target:.70}]){const w=createPlanetVolume(fixture.seed),n=vnorm(fixture.n),pos=vscale(n,planetSurfaceRadius(w,n)+3),base=makePlanetCamera(pos,planetTangentBasis(pos),{yaw:fixture.yaw,pitch:fixture.pitch,distance:580,width:1280,height:800,perspective:.16}),camera=safeVolumeExteriorCamera(w,base,pos,base.scale/base.distance),p=volumeCaveDecorCandidates(w,pos).find(x=>x.id===fixture.id),cache=createCaveDecorVisibility(w,{maxChecks:1});assert.ok(p);let old=null,oldAt=-Infinity;
  for(let i=0;i<=40;i++){const t=i*16,k=(i<=20?i:40-i)/20,lens={...camera,perspective:camera.perspective+(fixture.target-camera.perspective)*k},truth=caveDecorPhysicalVisible(w,lens,p);if(t-oldAt>=125){old=truth;oldAt=t;}if(old!==truth){stale++;if(old&&!truth)stalePositive++;}cache.begin(lens,0,t);assert.equal(cache.visible(p),truth);frames++;}
 }assert.ok(stalePositive>0);console.log('CAVE_LENS_VISIBILITY_TRACE',JSON.stringify({frames,oldStale:stale,oldStalePositive:stalePositive,newStale:0}));
});
