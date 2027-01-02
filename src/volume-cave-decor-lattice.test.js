import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlanetVolume,createVolumeSharedDensitySampler,sampleVolumeDensity,applyVolumeEdits,excavateVolume,vadd,vscale,vnorm,planetSurfaceRadius,VOLUME_VOXEL} from '../shared/simulation/planet-volume.js';
import {makePlanetCamera,planetTangentBasis} from '../shared/simulation/planet-camera.js';
import {volumeCaveDecorCandidates} from './volume-cave-decor.js';
import {caveDecorPhysicalVisible,createCaveDecorVisibility} from './volume-cave-decor-visibility.js';
import {volumeCameraPointVisible} from './volume-surface-depth.js';
test('bounded shared lattice cache is exact under hash collisions, repeated nodes, edits and replaced maps',()=>{
 const w=createPlanetVolume(1313),sample=createVolumeSharedDensitySampler(w,32),p=w.mouth.tunnel[3],base=p.map(v=>Math.floor(v/VOLUME_VOXEL)*VOLUME_VOXEL);
 for(let pass=0;pass<4;pass++){
  for(let i=0;i<600;i++){
   const q=vadd(base,[Math.sin(i*1.1)*70,Math.cos(i*.9)*60,(i%13)*7.25-45]);
   assert.equal(sample(q),sampleVolumeDensity(w,q));
   assert.equal(sample(q),sampleVolumeDensity(w,q));
  }
  if(pass===0){const n=vnorm([.13,.08,1]);assert.ok(excavateVolume(w,vscale(n,planetSurfaceRadius(w,n)-14),40).changed);}
  else if(pass===1){const q=base.map(v=>v/VOLUME_VOXEL),old=sample(base);applyVolumeEdits(w,[[q.join(':'),old>0?-512:512,100000]]);assert.notEqual(sample(base),old);}
  else if(pass===2)w.edits=new Map(w.edits);
 }
 for(const p of [[8192,0,0],[-8193,2,1],[0,8190,0]])assert.equal(sample(p),sampleVolumeDensity(w,p));
 assert.ok(sample.metrics().hits>0&&sample.metrics().misses>32);assert.equal(sample.metrics().capacity,32);
});
test('real cave decoration keeps every tested direction and cut visibility with the shared exact cache',()=>{
 for(const seed of [512,1313,117167442]){
  const w=createPlanetVolume(seed),p=w.mouth.tunnel[3],frame=planetTangentBasis(p),list=volumeCaveDecorCandidates(w,p).slice(0,40);
  assert.ok(list.length>0);
  const old=createCaveDecorVisibility(w,{maxChecks:48,ray:(w,c,p)=>volumeCameraPointVisible(w,c,p)}),next=createCaveDecorVisibility(w,{maxChecks:48});
  const references=list.map(x=>({...x})),cached=list.map(x=>({...x}));
  for(let i=0;i<40;i++){
   if(i===20)assert.ok(excavateVolume(w,vadd(p,vscale(vnorm(p),20)),36).changed);
   const c=makePlanetCamera(p,frame,{yaw:i*.27,pitch:.15+(i%11)*.11,distance:250,width:1280,height:800,perspective:.16,near:3,far:4200});
   old.begin(c,w.editSequence,i*16);next.begin(c,w.editSequence,i*16);
   for(let j=0;j<list.length;j++)assert.equal(next.visible(cached[j]),old.visible(references[j]));
  }
  assert.ok(next.metrics.lattice.hits>0);
 }
});
