import test from 'node:test';import assert from 'node:assert/strict';import {volumeLodSeam,volumeLodSeamGLSL,readyVolumeBackdropCut,volumePreparedMouthGLSL} from './volume-lod-seam.js';
test('the actual ready adjacent chunks drive a continuous seam instead of a hard square edge',()=>{
 const readiness={'-1:0:12':1,'1:0:12':.5,'0:1:12':1,'0:0:11':1},r=volumeLodSeam('0:0:12',id=>readiness[id]);
 assert.deepEqual(r.min,[0,0,3072]);assert.deepEqual(r.low,[0,1,0]);assert.deepEqual(r.high,[.5,0,1]);
 assert.match(volumeLodSeamGLSL(),/smoothstep/);
});

test('near backdrop is replaced only inside a proven fully loaded radius, with the same mask on both render passes',()=>{
 const p=[-327,208,2974],all=readyVolumeBackdropCut(p,()=>true);assert.equal(all,230);const missing=readyVolumeBackdropCut(p,id=>id!=='-2:0:12');assert.ok(missing<all&&missing>0);assert.equal(readyVolumeBackdropCut(p,()=>false),0);assert.match(volumePreparedMouthGLSL(),/uCut>35/);assert.match(volumePreparedMouthGLSL(),/distance\(point,uPlayer\)/);
});
