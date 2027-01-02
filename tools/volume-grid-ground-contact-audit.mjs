import {readFile} from 'node:fs/promises';
import {performance} from 'node:perf_hooks';
import assert from 'node:assert/strict';
import {createPlanetVolume,createVolumeSharedDensitySampler,planetSurfaceRadius,vscale} from '../shared/simulation/planet-volume.js';
import {raycastVolume,raycastVolumeContact} from '../shared/simulation/planet-volume-mesh.js';
import {volumeSurfaceProps} from '../shared/simulation/volume-surface.js';
import {volumeGridToRadial,gridFaceAt} from '../shared/simulation/volume-grid.js';
let fixtures=[];
for(const file of process.argv.slice(2)){
 const raw=JSON.parse(await readFile(file,'utf8')),w=createPlanetVolume(raw.seed,raw.volumeWorld),props=[...raw.units,...volumeSurfaceProps(w,w.mouth.approach,new Map(raw.natural??[]),1800)];
 const points=[];for(const p of props){const face=gridFaceAt(p.x,p.y)?.face;if(!face)continue;for(const [x,y] of [[p.x+p.w/2,p.y+p.h/2],...(p.kind==='drill'?[[p.x,p.y],[p.x+p.w,p.y],[p.x+p.w,p.y+p.h],[p.x,p.y+p.h]]:[])]){const n=volumeGridToRadial(x,y,face);if(n){const r=planetSurfaceRadius(w,n);points.push({o:vscale(n,r+80),d:vscale(n,-1)});}}}
 fixtures.push({w,points,seed:raw.seed});
}
function run(shared){
 const start=performance.now(),results=[];let hits=0,misses=0;
 for(const {w,points} of fixtures){const sample=createVolumeSharedDensitySampler(w,16384);for(const {o,d} of points){const h=shared?raycastVolumeContact(w,o,d,360,sample):raycastVolume(w,o,d,360);results.push(h?.point??null);}hits+=sample.metrics().hits;misses+=sample.metrics().misses;}
 return {ms:performance.now()-start,results,hits,misses};
}
const a=run(false),b=run(true);assert.deepEqual(a.results,b.results);let old=[],next=[],last;
for(let i=0;i<6;i++)for(const p of (i%2?[true,false]:[false,true])){const r=run(p);assert.deepEqual(r.results,a.results);(p?next:old).push(r.ms);if(p)last=r;}
const median=a=>a.slice().sort((x,y)=>x-y)[Math.floor(a.length/2)];
console.log('GROUND_CONTACT_PASS',JSON.stringify({fixtures:fixtures.map(x=>({seed:x.seed,points:x.points.length})),exact:a.results.length,old:median(old),new:median(next),oldEach:old,newEach:next,hits:last.hits,misses:last.misses}));
