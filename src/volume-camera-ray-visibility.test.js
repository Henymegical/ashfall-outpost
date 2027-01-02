import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlanetVolume,planetSurfaceRadius,vnorm,vscale,vsub,vadd,vlength,VOLUME_VOXEL} from '../shared/simulation/planet-volume.js';
import {raycastVolume} from '../shared/simulation/planet-volume-mesh.js';
import {volumeCameraRayBlocked} from './volume-surface-depth.js';
function reference(world,origin,direction,distance){const hit=raycastVolume(world,origin,direction,Math.max(3,distance-2.5));return Boolean(hit&&hit.distance<distance-4);}
test('visibility-only ray preserves physical crossing and endpoint tolerance across surface and interior views',()=>{
 let count=0;
 for(const seed of [512,1313,117167442]){const w=createPlanetVolume(seed);for(let i=0;i<16;i++){const n=vnorm([Math.sin(i*1.7)*.22,Math.cos(i*1.1)*.22,1]),r=planetSurfaceRadius(w,n),point=vscale(n,r-10-(i%5)*20);for(const height of [3,65,240,600]){const origin=vadd(vscale(n,r+height),[Math.sin(i*.8)*300,Math.cos(i*.9)*180,0]),delta=vsub(point,origin),distance=vlength(delta),d=vnorm(delta);assert.equal(volumeCameraRayBlocked(w,origin,d,distance),reference(w,origin,d,distance),`seed ${seed}, ray ${i}, height ${height}`);count++;}}}
 assert.equal(count,192);
});
test('edited high solid density extends visibility bound rather than skipping a filled node',()=>{const w=createPlanetVolume(1313),z=Math.ceil((w.radius+350)/VOLUME_VOXEL);w.edits.set('0:0:'+z,1024);w.editSequence++;const center=[0,0,z*VOLUME_VOXEL],origin=vadd(center,[0,0,180]),target=vadd(center,[0,0,-80]),delta=vsub(target,origin),distance=vlength(delta),d=vnorm(delta);assert.equal(reference(w,origin,d,distance),true);assert.equal(volumeCameraRayBlocked(w,origin,d,distance),true);});

test('visibility-only ray is equivalent on real cave decoration samples including open passages',async()=>{
 const {createVolumePlayer}=await import('../shared/simulation/planet-volume-player.js');const {makeVolumeInteriorCamera,createInteriorCameraRig,safeVolumeInteriorLens,stabilizeVolumeCameraScale}=await import('./volume-interior-camera.js');const {projectPlanetPoint,planetScreenRay}=await import('../shared/simulation/planet-camera.js');const {volumeCaveDecorCandidates}=await import('./volume-cave-decor.js');const {caveDecorPhysicalSamples}=await import('./volume-cave-decor-visibility.js');
 const w=createPlanetVolume(117167442),p=[578.5686358361851,209.71534359738536,2886.8747481405444],actor=createVolumePlayer(w,{position:p}),list=volumeCaveDecorCandidates(w,p);let clear=0,blocked=0;
 for(let yaw=0;yaw<Math.PI*2;yaw+=Math.PI/4){const base=makeVolumeInteriorCamera(w,actor,createInteriorCameraRig(),{yaw,pitch:.7,distance:120,avoidTight:true}),c=safeVolumeInteriorLens(w,stabilizeVolumeCameraScale(base,p,1.324815),p,1.324815);for(const decor of list)for(const point of caveDecorPhysicalSamples(decor,c)){const q=projectPlanetPoint(c,point);if(!q)continue;const ray=planetScreenRay(c,q.x,q.y),d=vlength(vsub(point,ray.origin)),expected=reference(w,ray.origin,ray.direction,d);assert.equal(volumeCameraRayBlocked(w,ray.origin,ray.direction,d),expected);expected?blocked++:clear++;}}
 assert.ok(clear>0&&blocked>0);
});
