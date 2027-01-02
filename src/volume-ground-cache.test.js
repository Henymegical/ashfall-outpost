import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createVolumeGroundCache,volumeGroundDependencyChunks} from './volume-ground-cache.js';
import {createPlanetVolume,excavateVolume,vnorm,vscale,vlength,vsub,volumeChunkKey} from '../shared/simulation/planet-volume.js';
import {canonicalVolumeCell,volumeUnitCenter} from '../shared/simulation/volume-grid.js';

const prop=n=>({...canonicalVolumeCell(n),kind:'belt',w:32,h:32,volumeGrid:true});
test('local physical mining invalidates actual ground rays but not distant anchors; new point equals fresh query',()=>{
 const w=createPlanetVolume(7),cache=createVolumeGroundCache(),a=prop([.25,.25,1]),b=prop([-1,.3,.2]),base=p=>volumeUnitCenter(w,p),get=(p,key)=>cache.get(key,base(p),16,()=>volumeUnitCenter(w,p,{accurate:true}));
 const aa=get(a,'a'),bb=get(b,'b');assert.ok(vlength(vsub(aa.point,bb.point))>1000);
 const start=aa.point,cut=excavateVolume(w,vscale(vnorm(start),vlength(start)-12),26);assert.equal(cut.error,null);assert.ok(cache.invalidate(cut.dirty)>=1);
 assert.equal(get(b,'b'),bb);const next=get(a,'a');assert.notEqual(next,aa);assert.notEqual(next.revision,aa.revision);assert.deepEqual(next.point,volumeUnitCenter(w,a,{accurate:true}));assert.ok(vlength(vsub(next.point,aa.point))>1);
 cache.clear();assert.notEqual(get(b,'b').revision,bb.revision);
});
test('ray dependency prism covers every sampled radial chunk and interpolation neighbours including face seams',()=>{
 for(const r of [[1,1,.1],[-1,1,.2],[0,0,1],[.5,-.4,1]]){
  const n=vnorm(r),base=vscale(n,3072),deps=new Set(volumeGroundDependencyChunks(base,32));
  for(let d=-280;d<=80;d+=4){const p=vscale(n,3072+d);for(let z=-16;z<=16;z+=16)for(let y=-16;y<=16;y+=16)for(let x=-16;x<=16;x+=16)assert.ok(deps.has(volumeChunkKey([p[0]+x,p[1]+y,p[2]+z])));}
 }
});
test('capacity eviction clears reverse dependencies; unrelated edits preserve exact cached values',()=>{
 const cache=createVolumeGroundCache(2),a=cache.get('a',[0,0,3072],16,()=>[0,0,3072]),b=cache.get('b',[3072,0,0],16,()=>[3072,0,0]);
 cache.get('c',[0,3072,0],16,()=>[0,3072,0]);assert.equal(cache.size,2);assert.equal(cache.invalidate(a.chunks),0);assert.equal(cache.get('b',[3072,0,0],16,()=>null),b);assert.equal(cache.metrics.evicted,1);
});
test('prop handle follows actual local excavation, changed grid coordinates, eviction and reset without stale ground',()=>{
 const w=createPlanetVolume(117167442),cache=createVolumeGroundCache(2),a=prop([.08,.12,1]),b=prop([-1,.3,.2]);const get=p=>cache.getProp(p,volumeUnitCenter(w,p),()=>volumeUnitCenter(w,p,{accurate:true}));
 const first=get(a);assert.equal(get(a),first);assert.equal(get({...a}),first);
 const cut=excavateVolume(w,vscale(vnorm(first.point),vlength(first.point)-12),26);assert.equal(cut.error,null);assert.ok(cache.invalidate(cut.dirty));assert.equal(first.alive,false);const after=get(a);assert.deepEqual(after.point,volumeUnitCenter(w,a,{accurate:true}));assert.notEqual(after,first);
 Object.assign(a,prop([.30,.12,1]));const moved=get(a);assert.notEqual(moved,after);assert.deepEqual(moved.point,volumeUnitCenter(w,a,{accurate:true}));get(b);assert.equal(after.alive,false);const c=prop([0,1,.2]);get(c);assert.equal(moved.alive,false);assert.notEqual(get(a),moved);const beforeReset=get(a);cache.clear();assert.equal(beforeReset.alive,false);assert.notEqual(get(a),beforeReset);assert.deepEqual(get(a).point,volumeUnitCenter(w,a,{accurate:true}));
});
