import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlanetVolume,vnorm,vscale,planetSurfaceRadius} from '../shared/simulation/planet-volume.js';
import {volumeLocalStarCut,volumeStarShadowNeeded,volumeStarTint} from './volume-star-visual.js';
import {VOLUME_STAR_INITIAL} from '../shared/simulation/volume-star-light.js';
test('star shadows stay active across the old section and interior handover for visible nearby exterior',()=>{
 for(const cutaway of [0,.3,.35,.36,.55,.75,1])for(const interior of [false,true])for(const depth of [0,20,48,75,120])assert.equal(volumeStarShadowNeeded({starShadows:true,cutaway,interior},depth),true);
 assert.equal(volumeStarShadowNeeded({starShadows:false},0),false);assert.equal(volumeStarShadowNeeded({orbitBlend:1},0),false);assert.equal(volumeStarShadowNeeded({},220),false);
});
test('stellar tint is tied to actual terrain depth of the receiver and not the observer cutaway',()=>{
 const w=createPlanetVolume(117167442),n=vnorm([-.11,.07,1]),r=planetSurfaceRadius(w,n),point=vscale(n,r),covered=vscale(n,r-120);
 assert.equal(volumeLocalStarCut(w,point),0);assert.equal(volumeLocalStarCut(w,covered),1);
 const outdoor=volumeStarTint(point,VOLUME_STAR_INITIAL,volumeLocalStarCut(w,point),0);
 for(const observerCut of [.2,.36,.8,1]){assert.deepEqual(volumeStarTint(point,VOLUME_STAR_INITIAL,volumeLocalStarCut(w,point),0),outdoor);assert.ok(observerCut>0);}
 assert.deepEqual(volumeStarTint(covered,VOLUME_STAR_INITIAL,volumeLocalStarCut(w,covered),0),[1,1,1]);
});

import {volumeStarShadowStrength} from './volume-star-visual.js';
test('near exterior shadows stay full in shallow cave entrances and deep/orbital transitions fade continuously',()=>{
 for(const depth of [0,14,27,49,120,130])assert.equal(volumeStarShadowStrength({cutaway:1,interior:true},depth),1);
 let previous=1;for(let d=130;d<=180;d++){const v=volumeStarShadowStrength({},d);assert.ok(v<=previous&&previous-v<.031);previous=v;}assert.equal(previous,0);
 previous=1;for(let i=65;i<=85;i++){const v=volumeStarShadowStrength({orbitBlend:i/100},0);assert.ok(v<=previous&&previous-v<.08);previous=v;}assert.equal(previous,0);
 assert.equal(volumeStarShadowStrength({starShadows:false},0),0);assert.ok(volumeStarShadowStrength({},158)>0&&volumeStarShadowStrength({},158)<.5);
});

test('sub-quantum direct stellar contribution can skip shadow lookup without changing pixel light',async()=>{
 const {VOLUME_STAR_DIRECT_LEVELS:levels,VOLUME_STAR_DIRECT_MIN:min,volumeStarGLSL}=await import('./volume-star-visual.js');
 assert.ok(min>0&&min<1/levels);const quantize=(d,v)=>Math.floor(d*v*levels)/levels;
 for(let i=0;i<1000;i++)for(const visible of [0,.001,.1,.25,.5,.75,.99,1])assert.equal(quantize(min*i/1000,visible),quantize(min*i/1000,1));
 assert.notEqual(quantize(1/levels,1),quantize(1/levels,0));assert.ok(volumeStarGLSL().includes(`floor(direct*${levels}.)/${levels}.`));
});
test('the actual solar horizon uses one continuous observer strength instead of two hard thresholds',async()=>{
 const {volumeStarObserverFade,volumeStarLocalShadowFade}=await import('./volume-star-visual.js'),p=[0,0,3072],direction=h=>[Math.sqrt(1-h*h),0,h];let prev=0,maxChange=0;
 for(let i=-150;i<=80;i++){const h=i/1000,star=direction(h),camera={starDirection:star},value=volumeStarShadowStrength(camera,0,p);assert.equal(value,volumeStarObserverFade(p,star));assert.ok(value>=prev);maxChange=Math.max(maxChange,value-prev);prev=value;}
 assert.equal(volumeStarObserverFade(p,direction(-.1)),0);assert.equal(volumeStarObserverFade(p,direction(.026)),1);assert.ok(maxChange<.013);assert.ok(volumeStarObserverFade(p,direction(-.02))>0);assert.equal(volumeStarLocalShadowFade(p,direction(.034)),0);assert.equal(volumeStarLocalShadowFade(p,direction(.076)),1);
});
test('shared illumination and cached surface radial preserve the exact previous tint including local lamp color',async()=>{
 const {volumeStarDirection}=await import('../shared/simulation/volume-star-light.js'),{vdot,vsub,vadd}=await import('../shared/simulation/planet-volume.js'),{surfaceLightFrame,sampleSurfaceLight,surfaceLightXY}=await import('./volume-surface-light-field.js');
 const w=createPlanetVolume(117167442),p=w.mouth.approach,field={count:1,size:2,frame:surfaceLightFrame(p,w.radius,1000),pixels:Uint8Array.from([20,70,100,255,90,40,20,255,0,30,80,255,60,30,10,255])};
 const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
 const old=(point,star,cut,exposure)=>{const h=vdot(vnorm(point),star),day=smooth(-.19,.18,h),warm=1-smooth(.06,.40,h),cave=smooth(.08,.75,cut),source=[.43+day*.57,.53+day*(.47-.08*warm),.66+day*(.34-.18*warm)].map(v=>v+(1-v)*cave),local=cut<.65?sampleSurfaceLight(field,point):null;return source.map((v,i)=>{const a=v*(1-.23*(1-exposure)*day*(1-cut));return local?a+(1-a)*Math.min(.9,local[i]*2.6)*(1-cut):a;});};
 for(let i=0;i<80;i++){const point=vadd(p,[i*5-200,(-1)**i*80,0]),n=vnorm(point),f=vdot(n,field.frame.radial);assert.deepEqual(surfaceLightXY(field.frame,point),[vdot(n,field.frame.right)*field.frame.radius/f,vdot(n,field.frame.forward)*field.frame.radius/f]);for(const cut of [0,.3,.7,1])for(const exposure of [0,.43,1]){const star=volumeStarDirection(i*18000);assert.deepEqual(volumeStarTint(point,star,cut,exposure,field),old(point,star,cut,exposure));}}
});
