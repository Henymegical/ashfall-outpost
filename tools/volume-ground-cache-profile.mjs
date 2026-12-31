import {performance} from 'node:perf_hooks';
import assert from 'node:assert/strict';
import {createPlanetVolume,excavateVolume,vnorm,vlength,vscale} from '../shared/simulation/planet-volume.js';
import {volumeUnitCenter} from '../shared/simulation/volume-grid.js';
import {createVolumeGroundCache} from '../src/volume-ground-cache.js';
// Geometry-only benchmark: same physical edits and exact ray results with
// old full invalidation versus localized dependency invalidation.
const seed=7,old=createPlanetVolume(seed),next=createPlanetVolume(seed),cache=createVolumeGroundCache(),props=Array.from({length:1024},(_,i)=>({kind:'belt',x:2560+i%32*32,y:2560+Math.floor(i/32)*32,w:32,h:32,volumeGrid:true}));
const bases=props.map(p=>volumeUnitCenter(old,p)),query=(w,i)=>volumeUnitCenter(w,props[i],{accurate:true}),cached=i=>cache.get(String(i),bases[i],16,()=>query(next,i)).point;
assert.deepEqual(props.map((_,i)=>query(old,i)),props.map((_,i)=>cached(i)));
const full=[],local=[],invalidated=[],missBefore=cache.metrics.misses;
for(const i of [25,251,477,703,929,113,339,565]){
 const p=query(old,i),q=query(next,i);assert.deepEqual(p,q);
 const cut=vscale(vnorm(p),vlength(p)-12),a=excavateVolume(old,cut,26),b=excavateVolume(next,cut,26);
 assert.equal(a.error,null);assert.deepEqual(a.dirty,b.dirty);invalidated.push(cache.invalidate(b.dirty));
 let t=performance.now();const expected=props.map((_,j)=>query(old,j));full.push(performance.now()-t);
 t=performance.now();const observed=props.map((_,j)=>cached(j));local.push(performance.now()-t);assert.deepEqual(observed,expected);
}
const sum=a=>a.reduce((s,n)=>s+n,0);
console.log(JSON.stringify({anchors:props.length,actualEdits:full.length,fullMs:sum(full),localMs:sum(local),fullQueries:props.length*full.length,localQueries:cache.metrics.misses-missBefore,invalidated,parity:true}));
