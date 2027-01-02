import {readFile} from 'node:fs/promises';
import {performance} from 'node:perf_hooks';
import assert from 'node:assert/strict';
import {createPlanetVolume} from '../shared/simulation/planet-volume.js';
import {volumeUnitCenter} from '../shared/simulation/volume-grid.js';
import {makePlanetCamera,planetTangentBasis} from '../shared/simulation/planet-camera.js';
import {volumeChartAxes} from '../src/volume-chart-art.js';
import {volumeBuildingProjection,projectVolumeModelVertex} from '../src/volume-building-projection.js';
import {buildingMeshModel,buildingMechanismModel} from '../src/building-mesh-models.js';
import {projectedVolumeModelTriangles,projectedVolumeModelBounds,volumeModelBoundsMayOverlap} from '../src/volume-model-projection-cache.js';
const jobs=[],counts=[];
for(const file of process.argv.slice(2)){
 const raw=JSON.parse(await readFile(file,'utf8')),w=createPlanetVolume(raw.seed,raw.volumeWorld),p=raw.players.local.actor.position,frame=planetTangentBasis(p),units=raw.units.filter(u=>['furnace','crate','machine','relay','assembler','freight','repairbay','cooler','medbay','missionyard','lamp','battery'].includes(u.kind)&&u.hp>0);
 let count=0;
 for(const u of units){
  const at=volumeUnitCenter(w,u,{accurate:true}),axes=volumeChartAxes(w,u,at),body=buildingMeshModel(u.kind,u.w,u.h,{bodyDir:u.dir??2})?.vertices;
  if(!body?.length)continue;const detail=buildingMechanismModel(u.kind,u.w,u.h,u.dir??2,{powered:u.powered,active:u.process&&u.enabled,phase:0.31})?.vertices??new Float32Array();
  for(let i=0;i<120;i++){
   const camera=makePlanetCamera(at,planetTangentBasis(at),{yaw:i*.153,pitch:.10+(i%11)*.12,distance:[300,580,1050][i%3],perspective:[.16,.5,1][i%3],width:1900,height:950}),physical=volumeBuildingProjection(camera,at,axes);
   if(!physical)continue;
   const x=(u.w*.5+25)*Math.sin(i*.48+u.x),y=(u.h*.5+50)*Math.cos(i*.31+u.y),rect=[x-8,x+8,y-32,y+4];jobs.push({body,detail,physical,rect});count++;
  }
 }counts.push({seed:raw.seed,units:units.length,jobs:count});
}
assert.ok(jobs.length);
function original(v,p){const a=[];for(let i=0;i<v.length;i+=21){const q=[];for(let j=i;j<i+21;j+=7)q.push(projectVolumeModelVertex(p,[v[j],v[j+1],v[j+2]]));a.push({p:q,l:Math.min(...q.map(x=>x[0])),r:Math.max(...q.map(x=>x[0])),t:Math.min(...q.map(x=>x[1])),b:Math.max(...q.map(x=>x[1]))});}return a;}
function run(next,verify=false){
 const start=performance.now();let exact=0,rejected=0,hash=0;
 for(const {body,detail,physical,rect:[l,r,t,b]} of jobs){
  const filter=a=>a.filter(q=>q.r>=l&&q.l<=r&&q.b>=t&&q.t<=b);
  const old=()=>filter([...original(body,physical),...original(detail,physical)]);
  let result;
  if(next){const bounds=projectedVolumeModelBounds(body,detail,physical,0);if(!volumeModelBoundsMayOverlap(bounds,l,r,t,b)){result=[];rejected++;}else result=filter([...projectedVolumeModelTriangles(body,physical,0,true),...projectedVolumeModelTriangles(detail,physical,0,false)]);if(verify)assert.deepEqual(result,old());}
  else result=old();
  exact+=result.length;hash=(hash+result.length*17)|0;
 }
 return {ms:performance.now()-start,exact,rejected,hash};
}
const a=run(false),b=run(true,true);assert.equal(a.exact,b.exact);
const old=[],next=[];let final;
for(let i=0;i<5;i++)for(const p of (i%2?[true,false]:[false,true])){const r=run(p);assert.equal(r.hash,a.hash);(p?next:old).push(r.ms);if(p)final=r;}
const median=a=>a.slice().sort((x,y)=>x-y)[Math.floor(a.length/2)];
console.log('RIGID_PROJECTION_CACHE_PASS',JSON.stringify({counts,jobs:jobs.length,exact:final.exact,rejected:final.rejected,oldMedianMs:median(old),newMedianMs:median(next),old,next}));
