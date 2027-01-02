import test from 'node:test';import assert from 'node:assert/strict';
import {starShadowFrame,starShadowProject,volumeShadowDistanceWeight} from './volume-star-shadow-map.js';
import {vnorm,vadd,vscale,vdot} from '../shared/simulation/planet-volume.js';
test('world shadow map faces star and depth orders nearer blockers ahead of receivers',()=>{
 const s=vnorm([-.3,-.5,.9]),p=[50,150,3072],frame=starShadowFrame(p,s);assert.ok(Math.abs(vdot(frame.up,s))<1e-10);assert.ok(Math.abs(vdot(frame.right,s))<1e-10);
 const a=starShadowProject(frame,p),b=starShadowProject(frame,vadd(p,vscale(s,50)));assert.ok(Math.abs(a[0]-b[0])<1e-10);assert.ok(Math.abs(a[1]-b[1])<1e-10);assert.ok(b[2]<a[2]);assert.ok(a.every(x=>x>.48&&x<.52));
});

test('distant star shadow fades monotonically in world space before its caster is retired',()=>{for(const kind of [true,false]){const start=kind?480:650,end=kind?650:850;assert.equal(volumeShadowDistanceWeight(start-5,kind),1);assert.equal(volumeShadowDistanceWeight(end+5,kind),0);let prior=1;for(let d=start;d<=end;d++){const next=volumeShadowDistanceWeight(d,kind);assert.ok(next<=prior&&prior-next<.015);prior=next;}assert.equal(prior,0);assert.ok(volumeShadowDistanceWeight((start+end)/2,kind)>0&&volumeShadowDistanceWeight((start+end)/2,kind)<1);}});

import {bindStarShadowUniforms} from './volume-star-shadow-map.js';
test('both renderer contexts bind fractional shadow strength, not a boolean cutoff',()=>{
 let strength;const gl={TEXTURE0:0,TEXTURE_2D:1,uniform1i(){},uniform1f(_,v){strength=v;},activeTexture(){},bindTexture(){},uniform3fv(){}};const frame={center:[0,0,0],right:[1,0,0],up:[0,1,0],star:[0,0,1]};
 bindStarShadowUniforms(gl,{}, {frame,strength:.27});assert.equal(strength,.27);bindStarShadowUniforms(gl,{}, {frame:null,strength:.8});assert.equal(strength,0);
});
