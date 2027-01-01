import test from 'node:test';import assert from 'node:assert/strict';
import {starShadowFrame,starShadowProject} from './volume-star-shadow-map.js';
import {vnorm,vadd,vscale,vdot} from '../shared/simulation/planet-volume.js';
test('world shadow map faces star and depth orders nearer blockers ahead of receivers',()=>{
 const s=vnorm([-.3,-.5,.9]),p=[50,150,3072],frame=starShadowFrame(p,s);assert.ok(Math.abs(vdot(frame.up,s))<1e-10);assert.ok(Math.abs(vdot(frame.right,s))<1e-10);
 const a=starShadowProject(frame,p),b=starShadowProject(frame,vadd(p,vscale(s,50)));assert.ok(Math.abs(a[0]-b[0])<1e-10);assert.ok(Math.abs(a[1]-b[1])<1e-10);assert.ok(b[2]<a[2]);assert.ok(a.every(x=>x>.48&&x<.52));
});
