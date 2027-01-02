import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlanetVolume,vnorm,vscale,vadd,planetSurfaceRadius,excavateVolume,volumeChunkKey} from '../shared/simulation/planet-volume.js';
import {makePlanetCamera,planetTangentBasis} from '../shared/simulation/planet-camera.js';
import {safeVolumeExteriorCamera} from './volume-interior-camera.js';
import {localVolumeChunkIds,volumeCameraGroundChunkIds,volumeVisibleEditedChunks} from './planet-volume-renderer.js';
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

test('distant visible excavations remain in the physical mesh request before the explorer approaches',()=>{const w=createPlanetVolume(512),n=vnorm([-.11,.07,1]),r=planetSurfaceRadius(w,n),position=vscale(n,r),frame=planetTangentBasis(position),ahead=vadd(vscale(frame.forward,Math.cos(-Math.PI/6)),vscale(frame.right,Math.sin(-Math.PI/6))),pit=vnorm(vadd(position,vscale(ahead,560))),surface=planetSurfaceRadius(w,pit),point=vscale(pit,surface);for(const d of [0,20,36])excavateVolume(w,vscale(pit,surface-d),38);const camera=makePlanetCamera(position,frame,{yaw:-Math.PI/6,pitch:.7,distance:580,perspective:.16,zoom:.55,far:4300});const ids=volumeVisibleEditedChunks(w,{...camera,cutaway:0},position);assert.ok(ids.length>0&&ids.length<=12);assert.ok(ids.includes(volumeChunkKey(point)));assert.ok(ids.some(id=>!localVolumeChunkIds(position).includes(id)));assert.deepEqual(volumeVisibleEditedChunks(w,{...camera,interior:true},position),[]);});
