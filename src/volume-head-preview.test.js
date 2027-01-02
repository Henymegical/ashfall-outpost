import test from 'node:test';import assert from 'node:assert/strict';
import {createPlanetVolume,starterGeologyBodies,vadd,vscale,vnorm,vsub} from '../shared/simulation/planet-volume.js';
import {createVolumePlayer,stepVolumePlayer} from '../shared/simulation/planet-volume-player.js';
import {undergroundHeadPlacement} from '../shared/simulation/volume-underground-head.js';
import {volumeHeadPreview,headPreviewMessage} from './volume-head-preview.js';
test('mount preview uses same physical gate as the server and never edits terrain',()=>{
 const world=createPlanetVolume(7),body=starterGeologyBodies(world).find(p=>p.material==='hematite'),actor=createVolumePlayer(world,{position:body.air});for(let i=0;i<100&&!actor.grounded;i++)stepVolumePlayer(world,actor,{x:0,y:0,yaw:0},50);const up=vnorm(actor.position),origin=vadd(actor.position,vscale(up,16)),direction=vnorm(vsub(body.contact,origin)),lower=vadd(actor.position,vscale(up,15)),haul={mode:'upper',points:[body.air,lower]},research={haulMaterialDelivered:8},hit={point:body.contact,direction,fromPointer:true,reachable:true};
 const preview=volumeHeadPreview(world,actor,haul,1,research,hit);assert.ok(preview.ok);assert.equal(preview.head.feet.length,4);assert.equal(preview.head.material,'hematite');assert.deepEqual(preview.head,undergroundHeadPlacement(world,actor,{lower,stock:1,unlocked:true},direction));assert.match(headPreviewMessage(preview),/4 опоры/);assert.equal(world.edits.size,0);
 assert.equal(volumeHeadPreview(world,actor,haul,1,research,{...hit,reachable:false}).reason,'no-target');assert.equal(volumeHeadPreview(world,actor,haul,0,research,hit).reason,'head-unavailable');assert.equal(volumeHeadPreview(world,{...actor,grounded:false},haul,1,research,hit).reason,'out-of-range');assert.equal(volumeHeadPreview(world,actor,{...haul,mode:'trace'},1,research,hit).reason,'haul-unavailable');assert.equal(volumeHeadPreview(world,actor,haul,1,research,{...hit,direction:up}).reason,'mount-on-sidewall');assert.equal(world.edits.size,0);
});
test('the first actual safe cut is shown separately from visible face material across real seeds',async()=>{
 const {createUndergroundHead,undergroundHeadTarget}=await import('../shared/simulation/volume-underground-head.js');let tested=0,mismatches=0,previousMismatches=0;
 for(const seed of [7,512,117167442,1313]){
  const world=createPlanetVolume(seed);
  for(const body of starterGeologyBodies(world)){
   const actor=createVolumePlayer(world,{position:body.air});for(let i=0;i<100&&!actor.grounded;i++)stepVolumePlayer(world,actor,{x:0,y:0,yaw:0},50);const lower=vadd(actor.position,vscale(vnorm(actor.position),15));
   for(let i=0;i<12;i++)for(const slope of [-.3,0,.3]){
    const theta=i*Math.PI/6,direction=vnorm(vadd(vadd(vscale(actor.frame.right,Math.cos(theta)),vscale(actor.frame.forward,Math.sin(theta))),vscale(actor.frame.up,slope))),candidate=createUndergroundHead(world,actor.position,direction);if(!candidate.ok)continue;
    const target=undergroundHeadTarget(world,candidate),legacy=undergroundHeadTarget(world,candidate,false),p=volumeHeadPreview(world,actor,{mode:'upper',points:[body.air,lower]},1,{haulMaterialDelivered:8},{point:candidate.firstContact,direction,fromPointer:true});
    if(target.error){assert.equal(p.ok,false);assert.equal(p.reason,target.error);continue;}
    assert.ok(p.ok);assert.deepEqual(p.head.firstCut,target);assert.equal(p.head.material,candidate.material);assert.match(headPreviewMessage(p),/Грань: .*первый срез:/);tested++;if(candidate.material!==target.material)mismatches++;if(candidate.material!==legacy.material)previousMismatches++;
   }
  }
  assert.equal(world.edits.size,0);
 }
 assert.ok(tested>80&&previousMismatches>15&&mismatches<previousMismatches);console.log('SAFE_HEAD_PREVIEW_ACTUAL',JSON.stringify({tested,mismatches,previousMismatches}));
});
test('a visible tiny lip outside every safe cutter lane is rejected before the drill is spent',async()=>{
 const {applyVolumeEdits}=await import('../shared/simulation/planet-volume.js'),{createUndergroundHead,undergroundHeadTarget}=await import('../shared/simulation/volume-underground-head.js');
 const world=createPlanetVolume(7),base=[0,0,2880],edits=[];let version=0;
 for(let x=-15;x<=15;x++)for(let y=-10;y<=10;y++)for(let z=170;z<=195;z++){
  const height=z*16-base[2],solid=height<=0||(x===1&&y===0&&height===16);edits.push([[x,y,z].join(':'),solid?1024:-1024,++version]);
 }
 applyVolumeEdits(world,edits);const direction=vnorm([1,0,.3]),head=createUndergroundHead(world,base,direction),actor={position:base,grounded:true,frame:{up:[0,0,1]}},lower=vadd(base,[0,0,15]);
 assert.ok(head.ok,'visible lip and supported feet alone appear valid');assert.equal(undergroundHeadTarget(world,head).error,'vein-exhausted-or-out-of-reach');const count=world.edits.size;
 const p=volumeHeadPreview(world,actor,{mode:'upper',points:[lower]},1,{haulMaterialDelivered:8},{point:head.firstContact,direction,fromPointer:true});
 assert.equal(p.ok,false);assert.equal(p.reason,'vein-exhausted-or-out-of-reach');assert.match(headPreviewMessage(p),/нет доступного первого среза/);
 assert.equal(undergroundHeadPlacement(world,actor,{lower,stock:1,unlocked:true},direction).ok,false);assert.equal(world.edits.size,count);
});
