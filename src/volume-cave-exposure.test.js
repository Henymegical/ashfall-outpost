import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resolveVolumeHeadlamp,volumeCaveLightPower,volumeCaveRayVisibility,volumeCaveObjectTint,createVolumeCaveExposure} from './volume-cave-exposure.js';
const source=[0,0,3072],lamp={source,heading:[1,0,0],active:true,shadowActive:true},front=[50,0,3060],back=[-50,0,3060];
test('the actual lamp pose has no camera dependence and does no surface density queries',()=>{
 let queries=0;const density=(_w,p)=>{queries++;return p[2]>3087?5:-5;},c={headForward:[1,0,0],cutaway:1,localLights:true,caveShadows:true};
 const surface=resolveVolumeHeadlamp({},source,c,0,density);assert.equal(surface.active,false);assert.equal(queries,0);
 const a=resolveVolumeHeadlamp({},source,{...c,yaw:0,pitch:.7},190,density),b=resolveVolumeHeadlamp({},source,{...c,yaw:2,pitch:1.2},190,density);
 assert.deepEqual(a,b);assert.deepEqual(a.source,[0,0,3084]);assert.ok(a.active&&a.shadowActive);assert.equal(resolveVolumeHeadlamp({},source,{...c,caveShadows:false},190,density).shadowActive,false);
});
test('CPU light response matches the directional GPU formula and physical solid wall blocks it',()=>{
 const p=volumeCaveLightPower(lamp,front),q=volumeCaveLightPower(lamp,back);assert.ok(p>q*1.6);assert.ok(Math.abs(p-volumeCaveLightPower({...lamp,heading:[-1,0,0]},back))<1e-10);
 assert.equal(volumeCaveLightPower(lamp,[300,0,3072]),0);assert.equal(volumeCaveLightPower({...lamp,active:false},front),0);
 assert.equal(volumeCaveRayVisibility({},source,front,()=>-5),1);assert.equal(volumeCaveRayVisibility({},source,front,(_w,p)=>p[0]>18&&p[0]<32?6:-5),0);
});
test('local actor exposure respects four-ray budget and caches unchanged geometry',()=>{
 let wall=true,read=0;const density=(_w,p)=>{read++;return wall&&p[0]>18&&p[0]<32?6:-5;},c=createVolumeCaveExposure({}, {density,clock:()=>0}),keys=Array.from({length:7},()=>({}));
 c.begin(lamp,1,16);const blocked=c.sample(keys[0],front,0);assert.deepEqual(blocked,volumeCaveObjectTint(0));for(const key of keys.slice(1))c.sample(key,front,0);assert.equal(c.metrics.sampled,4);
 const old=read;c.begin(lamp,1,16);assert.deepEqual(c.sample(keys[0],front,0),blocked);assert.equal(read,old);assert.equal(c.metrics.sampled,0);
 wall=false;c.begin(lamp,2,100);const open=c.sample(keys[0],front,0);assert.ok(open[0]>blocked[0]);assert.equal(c.metrics.sampled,1);
 c.begin({...lamp,shadowActive:false},2,16);const off=c.sample(keys[0],front,0);assert.ok(off[0]>=open[0]);assert.equal(c.metrics.sampled,0);
 c.begin({...lamp,active:false},2,16);assert.deepEqual(c.sample(keys[0],front,0),volumeCaveObjectTint(0));assert.equal(c.metrics.sampled,0);
});
