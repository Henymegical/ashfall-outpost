import {test} from 'node:test';
import assert from 'node:assert/strict';
import {volumeCaveDecorCandidates,paintVolumeCaveDecor} from './volume-cave-decor.js';
import {createPlanetVolume,volumeDepth,volumeHabitats,vadd,vscale,vnorm,vdot} from '../shared/simulation/planet-volume.js';
test('the actual starter mouth has prepared slope decor before the player descends',()=>{
 const world=createPlanetVolume(7),p=world.mouth.approach;
 assert.ok(volumeDepth(world,p)<20);
 const decor=volumeCaveDecorCandidates(world,p);
 assert.ok(decor.some(v=>v.id.startsWith(world.mouth.id+':arch:')&&v.type==='fungi'));
 assert.ok(decor.every(v=>volumeDepth(world,v.point)>=25));
});

import {VOLUME_CAVE_BIOMES,caveBiomeAt} from '../shared/simulation/volume-biome.js';
import {raycastVolume} from '../shared/simulation/planet-volume-mesh.js';

test('distinct cave communities follow real biome and supported rock, not an arbitrary depth palette',()=>{
 const w=createPlanetVolume(7),locations=[w.mouth.approach,...w.mouth.tunnel,...volumeHabitats(w,[0,0,2400],620).slice(0,4).map(h=>h.center),...volumeHabitats(w,[500,0,2200],620).slice(0,4).map(h=>h.center)];
 const types=new Set();
 for(const p of locations){
  const first=volumeCaveDecorCandidates(w,p);assert.deepEqual(first,volumeCaveDecorCandidates(w,p));
  for(const d of first){
   assert.equal(d.biome,caveBiomeAt(w,d.point));
   if(['shale','mineral'].includes(d.type))continue;
   assert.equal(d.type,VOLUME_CAVE_BIOMES[d.biome].flora);types.add(d.type);
   const up=vnorm(d.point),hit=raycastVolume(w,vadd(d.point,vscale(up,12)),vscale(up,-1),24);
   assert.ok(hit&&vdot(hit.normal,up)>.46,'attached to actual traversable rock');assert.ok(Array.isArray(d.normal)&&Math.abs(vdot(d.normal,d.normal)-1)<1e-6&&vdot(d.normal,up)>.46,'physical support normal is preserved for rendering');
  }
 }
 assert.deepEqual([...types].sort(),['fan','fungi','mat','prism']);
});
test('four cave communities have differing deterministic pixel silhouettes and not just palette swaps',()=>{
 const paint=type=>{let color=0,alpha=1;const cells=new Set();const view={fillStyle(c,a){color=c;alpha=a;},fillRect(x,y,w,h){if(alpha<.7)return;for(let j=y;j<y+h-.5;j+=1.6)for(let i=x;i<x+w-.5;i+=1.6)cells.add(Math.round(i/1.6)+','+Math.round(j/1.6));}};paintVolumeCaveDecor(view,{type,seed:.418,biome:'vein',mineral:'stone'});return [...cells].sort()};
 const shapes=['fungi','fan','mat','prism'].map(paint);assert.ok(shapes.every(s=>s.length>20));
 assert.equal(new Set(shapes.map(s=>s.join(';'))).size,4);
 assert.deepEqual(paint('fan'),shapes[1]);
});

import {createVolumeCaveDecorCandidateCache} from './volume-cave-decor.js';
import {excavateVolume,vsub} from '../shared/simulation/planet-volume.js';
test('exact site cache reuses static support rays across walking, while real excavation and world switches invalidate it',()=>{
 const w=createPlanetVolume(117167442),cache=createVolumeCaveDecorCandidateCache(),positions=[];
 for(let i=1;i<w.mouth.tunnel.length;i++)for(let j=0;j<3;j++)positions.push(vadd(w.mouth.tunnel[i-1],vscale(vsub(w.mouth.tunnel[i],w.mouth.tunnel[i-1]),j/3)));
 let hits=0,misses=0;
 for(const p of positions){assert.deepEqual(volumeCaveDecorCandidates(w,p,cache),volumeCaveDecorCandidates(w,p));hits+=cache.metrics.hits;misses+=cache.metrics.misses;}
 assert.ok(hits>misses,'walking reuses actual site supports');const p=positions.at(-1),before=volumeCaveDecorCandidates(w,p,cache),root=before.find(d=>d.type!=='mineral')??before[0];assert.ok(root);
 const edit=excavateVolume(w,root.point,42);assert.ok(edit.dirty.length>0);
 const after=volumeCaveDecorCandidates(w,p,cache);assert.deepEqual(after,volumeCaveDecorCandidates(w,p));assert.notDeepEqual(after,before);assert.equal(cache.metrics.hits,0,'real rock change refreshes supports');
 const other=createPlanetVolume(7);assert.deepEqual(volumeCaveDecorCandidates(other,other.mouth.approach,cache),volumeCaveDecorCandidates(other,other.mouth.approach));assert.equal(cache.metrics.hits,0);
});
