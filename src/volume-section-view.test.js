import test from 'node:test';
import assert from 'node:assert/strict';
import {volumeConnectedMaskBlend,volumeSectionViewDecision} from './volume-section-view.js';
test('real covered descent prewarms connected walkable aperture before the visible cut opens; exterior does not',()=>{
 assert.deepEqual(volumeSectionViewDecision(0,0,10),{preparing:false,preferWalk:false,active:false});
 assert.deepEqual(volumeSectionViewDecision(.05,0,60),{preparing:false,preferWalk:false,active:false});
 assert.deepEqual(volumeSectionViewDecision(.2,.8,80),{preparing:true,preferWalk:true,active:false});
 assert.deepEqual(volumeSectionViewDecision(.5,.8,80),{preparing:true,preferWalk:true,active:true});
 assert.equal(volumeConnectedMaskBlend(.40),0);assert.equal(volumeConnectedMaskBlend(.76),1);
 let prev=0;for(let i=0;i<101;i++){const p=volumeConnectedMaskBlend(i/100);assert.ok(p>=prev&&p<=1);prev=p;}
});
