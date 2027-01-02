import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlanetVolume} from '../shared/simulation/planet-volume.js';
import {makePlanetCamera,planetTangentBasis} from '../shared/simulation/planet-camera.js';
import {safeVolumeExteriorCamera} from './volume-interior-camera.js';
import {localVolumeChunkIds,volumeCameraGroundChunkIds} from './planet-volume-renderer.js';
test('the real owner seed at grazing pitch requires surface chunks beyond the actor-only neighbourhood',()=>{
 const world=createPlanetVolume(117167442),p=[0,0,3071],frame=planetTangentBasis(p),base=makePlanetCamera(p,frame,{yaw:.95758,pitch:.087266,distance:580,perspective:.16}),camera=safeVolumeExteriorCamera(world,base,p,1.324815),local=new Set(localVolumeChunkIds(p)),ids=volumeCameraGroundChunkIds(world,camera);
 assert.ok(ids.includes('-2:-2:11')&&ids.filter(x=>!local.has(x)).length>=5);
 assert.ok(ids.length<=20&&new Set(ids).size===ids.length);
 assert.deepEqual(volumeCameraGroundChunkIds(world,{...camera,interior:true}),[]);
 assert.deepEqual(volumeCameraGroundChunkIds(world,{...camera,pitch:.8}),[]);
});

test('temporary coarse terrain is extracted from actual density for the new visible foreground without full chunk generation',async()=>{
 const {meshVolumeChunk}=await import('../shared/simulation/planet-volume-mesh.js');const w=createPlanetVolume(117167442),id='-1:-2:11',preview=meshVolumeChunk(w,id,{preview:true}),full=meshVolumeChunk(w,id);assert.ok(preview.triangles>10&&preview.triangles<full.triangles*.35);assert.ok([...preview.positions].every(Number.isFinite));assert.equal(preview.revision,full.revision);
});
