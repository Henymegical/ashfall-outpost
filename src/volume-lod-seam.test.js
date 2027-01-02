import test from 'node:test';import assert from 'node:assert/strict';import {volumeLodSeam,volumeLodSeamGLSL,readyVolumeBackdropCut,volumePreparedMouthGLSL,readyEditedVolumeChunks,editedVolumeBounds} from './volume-lod-seam.js';
test('the actual ready adjacent chunks drive a continuous seam instead of a hard square edge',()=>{
 const readiness={'-1:0:12':1,'1:0:12':.5,'0:1:12':1,'0:0:11':1},r=volumeLodSeam('0:0:12',id=>readiness[id]);
 assert.deepEqual(r.min,[0,0,3072]);assert.deepEqual(r.low,[0,1,0]);assert.deepEqual(r.high,[.5,0,1]);
 assert.match(volumeLodSeamGLSL(),/smoothstep/);
});

test('near backdrop is replaced only inside a proven fully loaded radius, with the same mask on both render passes',()=>{
 const p=[-327,208,2974],all=readyVolumeBackdropCut(p,()=>true);assert.equal(all,230);const missing=readyVolumeBackdropCut(p,id=>id!=='-2:0:12');assert.ok(missing<all&&missing>0);assert.equal(readyVolumeBackdropCut(p,()=>false),0);assert.match(volumePreparedMouthGLSL(),/uCut>35/);assert.match(volumePreparedMouthGLSL(),/distance\(point,uPlayer\)/);
});

test('mask the actual edited voxel footprint, not an entire loaded chunk; stale or missing cells cannot mask terrain',()=>{const world={editChunks:new Map([['-2:0:11',new Set(['-21:6:189','-20:7:190'])],['-1:0:11',new Set(['-4:5:190'])],['0:0:12',new Set(['1:4:192'])]]),revisions:new Map([['-2:0:11',2],['-1:0:11',2],['0:0:12',1]])},meshes=new Map([['-2:0:11',{revision:2}],['-1:0:11',{revision:1}],['1:0:11',{revision:0}]]);const bounds=editedVolumeBounds(world,'-2:0:11');assert.deepEqual(bounds.min,[-368,64,2992]);assert.deepEqual(bounds.max,[-288,144,3072]);const data=readyEditedVolumeChunks(world,meshes,[-330,180,3037]);assert.deepEqual([...data.slice(0,8)],[-368,64,2992,1,-288,144,3072,1]);assert.ok(data.slice(8).every(x=>x===0));assert.match(volumePreparedMouthGLSL(),/greaterThanEqual\(point,low.xyz\)/);assert.ok(data[5]<256,'mask cannot create a crack at the unrelated chunk boundary');});
