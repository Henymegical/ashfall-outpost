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

test('stationary edited mask cache is exact and invalidates on every physical revision, including an out-of-order edit',async()=>{
 const {createEditedVolumeMaskCache}=await import('./volume-lod-seam.js'),world={editSequence:3,editChunks:new Map([['0:0:12',new Set(['1:4:192'])]]),revisions:new Map([['0:0:12',1]])},meshes=new Map([['0:0:12',{revision:1}]]),position=[0,0,3072],cache=createEditedVolumeMaskCache();
 const a=cache(world,meshes,position,'0:1',8,[]);assert.deepEqual(a,readyEditedVolumeChunks(world,meshes,position));assert.equal(cache(world,meshes,[...position],'0:1',8,[]),a);assert.ok(a.some(n=>n!==0));
 // The renderer epoch changes even if the global maximum edit sequence did not.
 world.revisions.set('0:0:12',2);const stale=cache(world,meshes,position,'1:1',8,[]);assert.ok(stale.every(n=>n===0));
 meshes.set('0:0:12',{revision:2});const restored=cache(world,meshes,position,'1:2',8,[]);assert.deepEqual(restored,readyEditedVolumeChunks(world,meshes,position));assert.ok(restored.some(n=>n!==0));
 const moved=cache(world,meshes,[1,0,3072],'1:2',8,[]);assert.notEqual(moved,restored);assert.deepEqual(moved,readyEditedVolumeChunks(world,meshes,[1,0,3072]));
});

test('coverage cache wakes at the precise fade deadline and immediately on mesh loss',async()=>{
 const {createVolumeReadinessCut}=await import('./volume-lod-seam.js'),meshes=new Map([['a',{installedAt:100}],['b',{installedAt:200}]]),position=[0,0,3072];let calls=0;
 const cut=createVolumeReadinessCut((p,ready)=>{calls++;return Number(ready('a'))+Number(ready('b'));});
 assert.equal(cut(position,meshes,1,100),0);assert.equal(cut(position,meshes,1,499),0);assert.equal(calls,1);
 assert.equal(cut(position,meshes,1,500),1);assert.equal(cut(position,meshes,1,599),1);assert.equal(calls,2);assert.equal(cut(position,meshes,1,600),2);assert.equal(calls,3);
 meshes.delete('a');assert.equal(cut(position,meshes,2,601),1);assert.equal(calls,4);
 const strict=createVolumeReadinessCut((p,ready)=>ready('b'),400,false);assert.equal(strict(position,meshes,2,600),false);assert.equal(strict(position,meshes,2,600.001),true);
});
test('fixed seam topology is reused but all six live fade values stay independent across frames and eviction',()=>{
 let fade=.25;const calls=[];const first=volumeLodSeam('0:0:12',id=>{calls.push(id);return fade;});
 assert.equal(calls.length,6);assert.deepEqual(first.low,[.75,.75,.75]);assert.deepEqual(first.high,[.75,.75,.75]);fade=.88;const second=volumeLodSeam('0:0:12',()=>fade);
 assert.equal(first.min,second.min);assert.ok(Object.isFrozen(second.min));assert.deepEqual(second.low,[.12,.12,.12]);assert.deepEqual(first.low,[.75,.75,.75]);for(let i=0;i<1100;i++)volumeLodSeam(i+':1:12',()=>1);
 assert.deepEqual(volumeLodSeam('0:0:12',()=>0),{min:[0,0,3072],low:[1,1,1],high:[1,1,1]});
});
