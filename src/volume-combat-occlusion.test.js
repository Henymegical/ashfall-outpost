import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createVolumeCombatOcclusion} from './volume-combat-occlusion.js';
const cam={interior:true,eye:[0,0,2900],view:[1,0,0],scale:400,perspective:1};
test('physical overlays reject a blocked midpoint, reuse rays and invalidate on rock edit or camera movement',()=>{
 let calls=0;const q=createVolumeCombatOcclusion({}, {ray:(_w,_c,p)=>{calls++;return p[0]!==5;}});
 q.begin(cam,0,0);assert.equal(q.segment([0,0,2900],[10,0,2900]),false);assert.equal(calls,3);
 q.begin(cam,0,16);assert.equal(q.segment([0,0,2900],[10,0,2900]),false);assert.equal(calls,3);
 q.begin(cam,1,32);assert.equal(q.visible([0,0,2900]),true);assert.equal(calls,4);
 q.begin({...cam,eye:[3,0,2900]},1,48);assert.equal(q.visible([0,0,2900]),true);assert.equal(calls,5);
});
test('ray budget is bounded, no warning is presented through an unverified wall, legacy cut unaffected',()=>{
 let calls=0;const q=createVolumeCombatOcclusion({}, {ray:()=>{calls++;return true;},maxRays:2});
 q.begin(cam,0,0);assert.ok(q.visible([1,0,2900]));assert.ok(q.visible([2,0,2900]));assert.equal(q.visible([3,0,2900]),false);assert.equal(calls,2);assert.equal(q.metrics.limited,1);
 q.begin({...cam,interior:false},0,16);assert.equal(q.visible([3,0,2900]),true);assert.equal(calls,2);
});
test('a point in a real nearby air pocket cannot expose combat UI through intervening stone',async()=>{
 const {createPlanetVolume,sampleVolumeDensity}=await import('../shared/simulation/planet-volume.js');
 const {planetTangentBasis,projectPlanetPoint}=await import('../shared/simulation/planet-camera.js');
 const {makeVolumeInteriorCamera,createInteriorCameraRig}=await import('./volume-interior-camera.js');
 const world=createPlanetVolume(7),position=[853.8607424144618,13.569992981306001,2727.607247433787],actor={position,frame:planetTangentBasis(position)};
 const camera=makeVolumeInteriorCamera(world,actor,createInteriorCameraRig(),{yaw:-Math.PI/6,pitch:.698,distance:120});
 const open=[915.6018979290653,133.55054985999863,2723.4006232765387],hidden=[1015.5163792955894,-146.5233931743423,2709.2343659565804];
 assert.ok([open,hidden].every(p=>sampleVolumeDensity(world,p)<-5&&projectPlanetPoint(camera,p)),'both actual air pockets project into view');
 const visibility=createVolumeCombatOcclusion(world);visibility.begin(camera,0,0);
 assert.equal(visibility.visible(open),true);assert.equal(visibility.visible(hidden),false);
 assert.equal(visibility.segment(open,hidden),false);
});

test('combat overlay rays cannot be reused after near clipping, blend or parallel origin changes',()=>{
 let calls=0;const q=createVolumeCombatOcclusion({}, {ray:()=>{calls++;return true;}}),c={...cam,perspective:.16,distance:50,near:.2,far:680,right:[0,1,0],up:[0,0,1]};const p=[0,0,2900];q.begin(c,0,0);assert.ok(q.visible(p));q.begin(c,0,1);assert.ok(q.visible(p));assert.equal(calls,1);
 q.begin({...c,perspective:.164},0,2);assert.ok(q.visible(p));assert.equal(calls,2);q.begin({...c,near:.01},0,3);assert.ok(q.visible(p));assert.equal(calls,3);q.begin({...c,distance:55},0,4);assert.ok(q.visible(p));assert.equal(calls,4);q.begin({...c,far:500},0,5);assert.ok(q.visible(p));assert.equal(calls,5);
});
