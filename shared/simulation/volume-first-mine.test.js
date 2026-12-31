import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlanetVolume,starterGeologyBodies,volumeGeology,manualVolumeDigPlan,excavateVolume,vnorm,vsub,volumeDepth,baseVolumeDensity,VOLUME_VOXEL,vdot,serializePlanetVolume,planetSurfaceRadius,vscale,vadd} from './planet-volume.js';
import {raycastVolume} from './planet-volume-mesh.js';

test('physical first-mine lenses are reachable in the existing cave and yield their real minerals over varied seeds',()=>{
 for(const seed of [...Array.from({length:16},(_,i)=>i),42,10000,4294967295]){
  const world=createPlanetVolume(seed),bodies=starterGeologyBodies(world);
  assert.deepEqual(bodies.map(b=>b.material),['hematite','resonite']);
  for(const body of bodies){
   const depth=volumeDepth(world,body.contact);assert.ok(body.material==='hematite'?depth>195&&depth<285:depth>100&&depth<205);
   assert.ok(baseVolumeDensity(world,body.air)<0&&baseVolumeDensity(world,body.contact)>=4);
   const hit=raycastVolume(world,body.air,vnorm(vsub(body.contact,body.air)),145);assert.equal(hit?.material,body.material);
   const plan=manualVolumeDigPlan(world,hit),award=excavateVolume(world,plan.center,plan.radius);
   assert.ok(!award.error&&award.reward[body.material]>0,'real extracted voxel is the selected metal/carbon, not a granted sample');
  }
  const reloaded=createPlanetVolume(seed,serializePlanetVolume(world));assert.deepEqual(starterGeologyBodies(reloaded),bodies,'geological bodies are seed-bound, not regenerated from dig progress');
 }
});
test('starter lenses have finite coherent physical reserves for thirty units of iron, with basalt host rock',()=>{
 for(const seed of [0,1,7,17,29,42,10000]){
  const w=createPlanetVolume(seed);
  for(const b of starterGeologyBodies(w)){
   const n=b.center.map(x=>Math.floor(x/VOLUME_VOXEL)),bound=Math.ceil(b.radii[0]/VOLUME_VOXEL)+1;let solid=0;
   for(let i=-bound;i<=bound;i++)for(let j=-bound;j<=bound;j++)for(let k=-bound;k<=bound;k++){
    const p=[(n[0]+i)*VOLUME_VOXEL,(n[1]+j)*VOLUME_VOXEL,(n[2]+k)*VOLUME_VOXEL],delta=vsub(p,b.center),q=b.axes.reduce((a,v,i)=>a+(vdot(delta,v)/b.radii[i])**2,0);
    if(q<.88&&volumeGeology(w,p)===b.material&&baseVolumeDensity(w,p)>4)solid++;
   }
   assert.equal(volumeGeology(w,vadd(b.center,vscale(b.axes[0],b.radii[0]*1.25))),'stone','distinct basalt host surrounds the coherent lens');
   assert.ok(solid>=(b.material==='hematite'?60:30),`${seed}: ${b.material} physically solid reserve ${solid}`);
  }
 }
});
test('first outpost shelf contains only basic material, while deep lenses and distant copper remain physical',()=>{
 const w=createPlanetVolume(7);for(let x=-.17;x<=.17;x+=.04)for(let y=-.17;y<=.17;y+=.04){const n=vnorm([x,y,1]);if(n[2]<Math.cos(650/w.radius))continue;for(const depth of [4,18,40,70,100,150]){const p=vscale(n,planetSurfaceRadius(w,n)-depth);assert.ok(!['hematite','cuprite','cassiterite'].includes(volumeGeology(w,p)));}}
});

test('actual deep cut evidence requires a continuous carried return; a missing bag or discontinuity earns nothing',async()=>{
 const {createVolumeProgramme,createVolumeSurvey,updateVolumeSurvey,surveyMining}=await import('./volume-programme.js');
 const w=createPlanetVolume(7),programme=createVolumeProgramme(),s=createVolumeSurvey({},[0,0,3072]),bag={hematite:0,resonite:0};
 updateVolumeSurvey(programme,s,[0,0,3072],0);
 for(const body of starterGeologyBodies(w)){
  const hit=raycastVolume(w,body.air,vnorm(vsub(body.contact,body.air)),145),plan=manualVolumeDigPlan(w,hit),award=excavateVolume(w,plan.center,plan.radius);
  for(const [k,n] of Object.entries(award.reward))bag[k]=(bag[k]??0)+n;
  surveyMining(s,250,award.reward,w,award.samples);
 }
 // The survey tracker checks continuity, not an arbitrary depth jump.
 const walk=[[60,0,3020],[100,0,2940],[155,0,2860],[100,0,2940],[60,0,3020],[0,0,3072]];
 for(let i=0;i<walk.length;i++)updateVolumeSurvey(programme,s,walk[i],[50,130,220,130,50,0][i],{carried:bag});
 assert.ok(programme.deepHematiteReturned>0&&programme.deepGraphiteReturned>0);
 const old=programme.deepHematiteReturned;
 updateVolumeSurvey(programme,s,[60,0,3020],50);updateVolumeSurvey(programme,s,[100,0,2940],130);
 s.hematite=32;s.mined=4;updateVolumeSurvey(programme,s,[0,0,3072],0,{discontinuity:true,carried:bag});
 assert.equal(programme.deepHematiteReturned,old);
 updateVolumeSurvey(programme,s,[60,0,3020],50);updateVolumeSurvey(programme,s,[100,0,2940],130);
 s.hematite=32;s.mined=4;updateVolumeSurvey(programme,s,[60,0,3020],50);updateVolumeSurvey(programme,s,[0,0,3072],0,{carried:{}});
 assert.equal(programme.deepHematiteReturned,old,'deep sample left underground cannot claim transport');
});

test('first iron credit follows actual furnace output on a physical belt, not stock cycling or test power',async()=>{
 const {unit,supply,tick}=await import('./factory.js');const {createVolumeProgramme}=await import('./volume-programme.js');
 const w=createPlanetVolume(7),programme=createVolumeProgramme(),u=(k,x,y)=>({...unit(k,x,y,0),volumeGrid:true});
 const units=[u('relay',2880,3040),u('machine',3072,3040),u('furnace',3104,2976),u('belt',3168,2976),u('crate',3200,2976)],furnace=units[2],belt=units[3],crate=units[4];
 const m={volumeWorld:w,volumeUpdates:new Set(),volumeRevision:0,research:{volume:programme},powerOverride:false};
 for(const body of starterGeologyBodies(w)){const hit=raycastVolume(w,body.air,vnorm(vsub(body.contact,body.air)),145),plan=manualVolumeDigPlan(w,hit),award=excavateVolume(w,plan.center,plan.radius);furnace[body.material]=Math.min(8,award.reward[body.material]??0);}
 assert.ok(furnace.hematite>=2&&furnace.resonite>=1);supply(units);
 for(let i=0;i<180;i++)tick(units,50,[],m);
 assert.ok(programme.ironProduced>=1&&programme.ironDelivered>=1&&crate.iron>=1);
 const delivered=programme.ironDelivered;belt.iron=1;belt.elapsed=900;tick(units,50,[],m);assert.equal(programme.ironDelivered,delivered,'an untagged stock item never repeats the successful production witness');
});
