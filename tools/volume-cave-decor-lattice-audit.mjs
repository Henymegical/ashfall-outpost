import {readFile} from 'node:fs/promises';
import {performance} from 'node:perf_hooks';
import assert from 'node:assert/strict';
import {createPlanetVolume,vnorm,vscale,vadd,planetSurfaceRadius,excavateVolume} from '../shared/simulation/planet-volume.js';
import {makePlanetCamera,planetTangentBasis} from '../shared/simulation/planet-camera.js';
import {volumeCaveDecorCandidates} from '../src/volume-cave-decor.js';
import {createCaveDecorVisibility} from '../src/volume-cave-decor-visibility.js';
import {volumeCameraPointVisible} from '../src/volume-surface-depth.js';
const fixtures=[];
for(const file of process.argv.slice(2)){
 const raw=JSON.parse(await readFile(file,'utf8'));const world=createPlanetVolume(raw.seed,raw.volumeWorld);const p=world.mouth.approach,depthPoint=world.mouth.tunnel[3];
 for(const position of [p,depthPoint]){
  const frame=planetTangentBasis(position),decor=volumeCaveDecorCandidates(world,position).slice(0,48);
  const cameras=Array.from({length:120},(_,i)=>makePlanetCamera(position,frame,{yaw:i*.145,pitch:.12+1.23*(.5+.5*Math.sin(i*.22)),distance:position===p?580:240,width:1900,height:950,perspective:.16,near:3,far:4200}));
  fixtures.push({world,decor,cameras,seed:raw.seed});
 }
}
assert.ok(fixtures.length);
function run(shared){
 const start=performance.now(),results=[];let hits=0,misses=0,rays=0,visible=0,hidden=0,limited=0;
 for(const {world,decor,cameras} of fixtures){
  const cache=createCaveDecorVisibility(world,{maxChecks:24,...(shared?{}:{ray:(w,c,p)=>volumeCameraPointVisible(w,c,p)})}),items=decor.map(p=>({...p,physicalSight:null}));
  for(const [i,c] of cameras.entries()){
   cache.begin(c,world.editSequence,i*16);for(const p of items){const ok=cache.visible(p);results.push(ok);if(ok)visible++;else hidden++;}
   rays+=cache.metrics.sampled;limited+=cache.metrics.limited;
  }
  hits+=cache.metrics.lattice?.hits??0;misses+=cache.metrics.lattice?.misses??0;
 }
 return {ms:performance.now()-start,results,hits,misses,rays,visible,hidden,limited};
}
const warmOld=run(false),warmNew=run(true);assert.deepEqual(warmOld.results,warmNew.results);
const old=[],next=[];let final;
for(let i=0;i<6;i++)for(const current of (i%2?[true,false]:[false,true])){const r=run(current);assert.deepEqual(r.results,warmOld.results);(current?next:old).push(r.ms);if(current)final=r;}
const median=a=>a.slice().sort((x,y)=>x-y)[Math.floor(a.length/2)];
console.log('CAVE_DECOR_LATTICE_PASS',JSON.stringify({fixtures:fixtures.map(f=>({seed:f.seed,decor:f.decor.length,frames:f.cameras.length})),oldMedianMs:median(old),newMedianMs:median(next),old,next,exact:final.results.length,visible:final.visible,hidden:final.hidden,checks:final.rays,budgetLimited:final.limited,latticeHits:final.hits,latticeMisses:final.misses}));
