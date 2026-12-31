import {test} from 'node:test';import assert from 'node:assert/strict';
import {volumeNatureRadius,volumeNatureRange,volumeNatureOpacity,volumeDistanceFade,volumeEaseVisibility,volumeHorizonFade,volumeSurfaceFade} from './volume-nature-stream.js';
test('preload covers normal and ultrawide view at maximum zoom plus motion/fade guard',()=>{
 for(const [w,h] of [[1280,720],[1920,1080],[2560,1080],[3440,1440],[2560,720]]){const half=1150*Math.tan(55*Math.PI/360),visible=Math.hypot(half*w/h,half/Math.sin(Math.PI/4)),r=volumeNatureRange(w,h);assert.ok(r.preload>=visible+400);assert.ok(r.fadeEnd<r.prepare&&r.prepare<r.preload);assert.ok(r.fadeStart<r.fadeEnd);}
 assert.equal(volumeNatureRadius(400,800),2450);assert.equal(volumeNatureRadius(8000,400),3400);
});
test('new distant nature fades smoothly in both directions without hiding nearby collision',()=>{
 assert.equal(volumeNatureOpacity(0,1500),0);assert.equal(volumeNatureOpacity(240,1500),.5);assert.equal(volumeNatureOpacity(480,1500),1);assert.equal(volumeNatureOpacity(0,100),0);assert.equal(volumeNatureOpacity(90,100),.5);assert.equal(volumeNatureOpacity(180,100),1);assert.ok(Math.abs(volumeNatureOpacity(120,119)-volumeNatureOpacity(120,121))<.001);
 const r=volumeNatureRange(1920,1080);assert.equal(volumeDistanceFade(r.fadeStart,r.fadeStart,r.fadeEnd),1);assert.equal(volumeDistanceFade((r.fadeStart+r.fadeEnd)/2,r.fadeStart,r.fadeEnd),.5);assert.equal(volumeNatureOpacity(900,r.fadeEnd,r),0);assert.ok(volumeEaseVisibility(1,0,50)<1&&volumeEaseVisibility(1,0,50)>.5);
});

test('nature fades before the physical horizon cull',()=>{assert.equal(volumeHorizonFade(-20),0);assert.equal(volumeHorizonFade(30),.5);assert.equal(volumeHorizonFade(80),1);});

test('surface layers disappear continuously before the underground data is retired',()=>{assert.equal(volumeSurfaceFade(0),1);assert.equal(volumeSurfaceFade(1),0);let last=1;for(let i=1;i<=100;i++){const a=volumeSurfaceFade(i/100);assert.ok(a<=last&&last-a<.025);last=a;}});
