import test from 'node:test';import assert from 'node:assert/strict';
import {createPlanetVolume,planetSurfaceRadius,vnorm,vscale} from '../shared/simulation/planet-volume.js';
import {createVolumeStarExposure,volumeTerrainStarExposure} from './volume-star-exposure.js';
test('terrain exposure ignores the camera, respects horizon and limits per-frame ray samples',()=>{const w=createPlanetVolume(7),r=vnorm([0,0,1]),p=vscale(r,planetSurfaceRadius(w,r));assert.equal(volumeTerrainStarExposure(w,p,r),1);assert.equal(volumeTerrainStarExposure(w,p,vscale(r,-1)),1);const c=createVolumeStarExposure(w);c.begin(p,r,0,true);for(let i=0;i<100;i++)c.sample({},p);assert.ok(c.metrics.sampled<=10);c.begin(p,r,1,false);assert.equal(c.sample({},p),1);assert.equal(c.metrics.sampled,0);});
test('an actual edited density ridge blocks the light and its removal restores exposure',()=>{const r=vnorm([0,0,1]),star=vnorm([1,0,.35]),clear=createPlanetVolume(7),p=vscale(r,planetSurfaceRadius(clear,r));assert.equal(volumeTerrainStarExposure(clear,p,star),1);const edits=[];for(let x=3;x<=7;x++)for(let y=-2;y<=2;y++)for(let z=Math.floor(p[2]/16);z<=Math.floor(p[2]/16)+5;z++)edits.push([[x,y,z].join(':'),512]);const blocked=createPlanetVolume(7,{edits});assert.equal(volumeTerrainStarExposure(blocked,p,star),0);assert.equal(volumeTerrainStarExposure(clear,p,star),1);});

test('terrain tint blend is time-based and same-key rendering cannot advance it twice per frame',()=>{
 const position=[0,0,3072],star=[0,0,1],once=(dt,repeats)=>{const c=createVolumeStarExposure({}, {trace:()=>0,clock:()=>0}),key={};let result;for(let t=0;t<240;t+=dt){c.begin(position,star,0,true,dt);result=c.sample(key,position);for(let n=0;n<repeats;n++)assert.equal(c.sample(key,position),result,'second render pass must preserve the same tint');assert.ok(c.metrics.sampled<=1&&c.metrics.used===1);}return result;};assert.equal(once(10,4),once(40,0));assert.equal(once(10,0),.15);
});
test('stale terrain tint fades rather than trapping dark objects behind invalidated ray budget',()=>{
 const point=[0,0,3072],star=[0,0,1],key={},c=createVolumeStarExposure({}, {trace:()=>0,clock:()=>0});for(let i=0;i<8;i++){c.begin(point,star,0,true,60);c.sample(key,point);}c.begin(point,star,1,true,60);for(let i=0;i<10;i++)c.sample({},point);const faded=c.sample(key,point);assert.ok(faded>.3&&faded<.8,'old excavation shadow moves smoothly toward neutral when budget is filled');assert.equal(c.metrics.sampled,10);c.begin(point,star,1,true,60);assert.ok(c.sample(key,point)<faded,'resampled terrain restores the actual occlusion');
});

test('CPU receiver exposure uses the same gradual global shadow strength without double advancing the cache',()=>{
 const p=[0,0,3072],star=[0,0,1],key={},c=createVolumeStarExposure({}, {trace:()=>0,clock:()=>0});for(let i=0;i<20;i++){c.begin(p,star,0,1,100);c.sample(key,p);}
 c.begin(p,star,0,.4,16);assert.ok(Math.abs(c.sample(key,p)-.6)<.06);assert.equal(c.sample(key,p),c.sample(key,p));c.begin(p,star,0,0,16);assert.equal(c.sample(key,p),1);
});
test('CPU terrain exposure fades continuously across its local ray horizon',()=>{
 const p=[0,0,3072],star=h=>[Math.sqrt(1-h*h),0,h],key={},c=createVolumeStarExposure({}, {trace:()=>0,clock:()=>0});for(let i=0;i<20;i++){c.begin(p,star(.08),0,1,100);c.sample(key,p);}
 let prior=0;for(let i=80;i>=30;i--){const s=star(i/1000);c.begin(p,s,0,1,16);const a=c.sample(key,p);assert.ok(a>=prior-1e-10&&a-prior<.05);assert.equal(c.sample(key,p),a);if(i<35)assert.equal(c.metrics.sampled,0);prior=a;}assert.equal(prior,1);
});
