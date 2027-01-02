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
