import test from 'node:test';
import assert from 'node:assert/strict';
import {volumeFaunaArtAnchor,volumeFaunaBodySamples,volumeFaunaPhysicalVisible,createVolumeFaunaVisibility} from './volume-fauna-visibility.js';
import {createPlanetVolume,vlength,vsub,vnorm,vscale,vadd,sampleVolumeDensity,excavateVolume,planetSurfaceRadius} from '../shared/simulation/planet-volume.js';
import {makePlanetCamera,planetTangentBasis} from '../shared/simulation/planet-camera.js';
test('cave and surface fauna use a bounded support correction without moving authoritative actors',()=>{
 const p=[0,0,2900],copy=[...p],under=(_w,q)=>q[2]<2904?4:-5,anchor=volumeFaunaArtAnchor({},p,12,under);assert.deepEqual(p,copy);assert.ok(anchor.valid&&anchor.lift>=4&&anchor.lift<=12);const wall=volumeFaunaArtAnchor({},p,12,()=>4);assert.equal(wall.valid,false);assert.equal(wall.lift,0);
 const world=createPlanetVolume(7),m=world.mouth,ground=m.tunnel[4],actor=[...ground];const actual=volumeFaunaArtAnchor(world,actor,18);assert.deepEqual(actor,ground);assert.ok(actual.lift<=18);if(actual.valid)assert.ok(sampleVolumeDensity(world,vadd(actor,vscale(vnorm(actor),actual.lift)))<-.25);
});
test('physical body samples distinguish a fully blocked creature from one visible edge',()=>{
 const p=[0,0,2900],camera=makePlanetCamera(p,planetTangentBasis(p),{pitch:.6,distance:45});camera.interior=true;const samples=volumeFaunaBodySamples(p,camera,18);assert.equal(samples.length,5);assert.ok(samples.every(q=>vlength(vsub(q,p))<40));let rays=0;
 assert.equal(volumeFaunaPhysicalVisible({},camera,p,18,()=>{rays++;return false;},()=>-5),false);assert.equal(rays,5);
 const edge=samples[2];assert.equal(volumeFaunaPhysicalVisible({},camera,p,18,(_w,_c,q)=>vlength(vsub(edge,q))<.01,()=>-5),true);
 assert.equal(volumeFaunaPhysicalVisible({},camera,p,18,()=>true,()=>3),false);
});
test('cave fauna checks are bounded by actual ray count and invalidate immediately after edits',()=>{
 const p=[0,0,2900],camera=makePlanetCamera(p,planetTangentBasis(p),{pitch:.6,distance:45});camera.interior=true;let visible=false,count=0;const cache=createVolumeFaunaVisibility({}, {ray:()=>{count++;return visible;},density:()=>-5,maxChecks:10,maxRays:8,clock:()=>0}),a={},b={},c={};
 cache.begin(camera,1,0);assert.equal(cache.visible(a,p,10),false);assert.equal(cache.visible(a,p,10),false);assert.equal(count,5);assert.equal(cache.visible(b,p,10),false);assert.equal(count,8);assert.equal(cache.visible(c,p,10),false);assert.equal(cache.metrics.rays,8);assert.ok(cache.metrics.limited>=1);
 visible=true;cache.begin(camera,2,1);assert.equal(cache.visible(a,p,10),true);assert.equal(count,9);assert.equal(cache.visible(a,p,10),true);assert.equal(count,9);
 cache.begin({...camera,interior:false},2,2);assert.equal(cache.visible(b,p,10),true);assert.equal(count,9);
});

test('real excavated separate pockets hide fauna from the physical camera until the connecting wall is mined',()=>{
 const w=createPlanetVolume(512),n=vnorm([.35,-.3,1]),r=planetSurfaceRadius(w,n),a=vscale(n,r-170),f=planetTangentBasis(a),b=vadd(a,vscale(f.forward,120));assert.ok(sampleVolumeDensity(w,vadd(a,vscale(f.forward,60)))>0);
 for(const p of [a,b])assert.equal(excavateVolume(w,p,34).error,null);const feet=vadd(b,vscale(n,-12)),camera=makePlanetCamera(vadd(a,vscale(n,-15)),f,{yaw:0,pitch:.1,distance:18,perspective:1,near:.2,far:300});camera.interior=true;
 assert.ok(sampleVolumeDensity(w,camera.eye)<0);assert.ok(volumeFaunaBodySamples(feet,camera,10).every(p=>sampleVolumeDensity(w,p)<0));assert.equal(volumeFaunaPhysicalVisible(w,camera,feet,10),false);
 for(let i=1;i<6;i++)assert.equal(excavateVolume(w,vadd(a,vscale(f.forward,i*20)),30).error,null);assert.equal(volumeFaunaPhysicalVisible(w,camera,feet,10),true);
});

test('budget deferral can only keep a near visible body with actual depth available, never after rock revision',()=>{
 const p=[0,0,2900],c=makePlanetCamera(p,planetTangentBasis(p),{pitch:.6,distance:45});c.interior=true;const cache=createVolumeFaunaVisibility({}, {maxChecks:1,maxRays:5,clock:()=>0,ray:()=>true,density:()=>-5}),actor={},other={};
 cache.begin(c,1,0);assert.equal(cache.visible(actor,p,10),true);
 const moved={...c,eye:vadd(c.eye,[5,0,0])};cache.begin(moved,1,50);assert.equal(cache.visible(other,p,10),true);assert.equal(cache.visible(actor,p,10,false),false);assert.equal(cache.visible(actor,p,10,true),true);
 cache.begin(moved,2,51);assert.equal(cache.visible(other,p,10),true);assert.equal(cache.visible(actor,p,10,true),false);
});

test('cave body visibility rechecks optical blend changes and never defers to a visible record with the wrong lens',()=>{
 const p=[0,0,2900],c=makePlanetCamera(p,planetTangentBasis(p),{pitch:.6,distance:45,perspective:.16});c.interior=true;const changed={...c,perspective:.164},cache=createVolumeFaunaVisibility({}, {maxChecks:1,maxRays:5,clock:()=>0,ray:(_w,cam)=>cam.perspective===.16,density:()=>-5}),actor={},other={};
 cache.begin(c,0,0);assert.equal(cache.visible(actor,p,10,true),true);cache.begin(changed,0,10);assert.equal(cache.visible(actor,p,10,true),false);assert.equal(cache.metrics.sampled,1);
 cache.begin(c,0,20);assert.equal(cache.visible(actor,p,10,true),true);cache.begin(changed,0,30);assert.equal(cache.visible(other,p,10,true),false);assert.equal(cache.visible(actor,p,10,true),false);assert.equal(cache.metrics.limited,1);
});
