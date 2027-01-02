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
