import test from 'node:test';import assert from 'node:assert/strict';import {volumeLodSeam,volumeLodSeamGLSL,readyVolumeBackdropCut,volumePreparedMouthGLSL,readyEditedVolumeChunks} from './volume-lod-seam.js';
test('the actual ready adjacent chunks drive a continuous seam instead of a hard square edge',()=>{
 const readiness={'-1:0:12':1,'1:0:12':.5,'0:1:12':1,'0:0:11':1},r=volumeLodSeam('0:0:12',id=>readiness[id]);
 assert.deepEqual(r.min,[0,0,3072]);assert.deepEqual(r.low,[0,1,0]);assert.deepEqual(r.high,[.5,0,1]);
 assert.match(volumeLodSeamGLSL(),/smoothstep/);
});

test('near backdrop is replaced only inside a proven fully loaded radius, with the same mask on both render passes',()=>{
 const p=[-327,208,2974],all=readyVolumeBackdropCut(p,()=>true);assert.equal(all,230);const missing=readyVolumeBackdropCut(p,id=>id!=='-2:0:12');assert.ok(missing<all&&missing>0);assert.equal(readyVolumeBackdropCut(p,()=>false),0);assert.match(volumePreparedMouthGLSL(),/uCut>35/);assert.match(volumePreparedMouthGLSL(),/distance\(point,uPlayer\)/);
});

 test('coarse globe never plugs a fully ready edited seam; stale or missing cells cannot mask terrain',()=>{const world={editChunks:new Map([['-1:0:11',new Set(['0:0:0'])],['0:0:11',new Set(['0:0:0'])],['0:0:12',new Set(['0:0:0'])]]),revisions:new Map([['-1:0:11',2],['0:0:11',2],['0:0:12',2]])},meshes=new Map([['-1:0:11',{revision:2}],['0:0:11',{revision:1}],['1:0:11',{revision:0}]]);const data=readyEditedVolumeChunks(world,meshes,[0,180,3037]);assert.deepEqual([...data.slice(0,4)],[-1,0,11,1]);assert.ok(data.slice(4).every(x=>x===0));assert.match(volumePreparedMouthGLSL(),/all\(equal\(cell,edited.xyz\)\)/);});
