import {test} from 'node:test';
import assert from 'node:assert/strict';
import {volumeNaturalShadowHull} from './volume-star-casters.js';
import {vsub,vdot,vnorm} from '../shared/simulation/planet-volume.js';
test('all low-poly natural shadow hulls attach to real surface rather than floating above it',()=>{
 const p=[240,110,3040],n=vnorm(p);
 for(const kind of ['tree','crystal','rock']){const hull=volumeNaturalShadowHull(p,{kind,w:64,artHeight:48}),z=[];for(let i=0;i<hull.length;i+=3)z.push(vdot(vsub(hull.slice(i,i+3),p),n));assert.ok(Math.min(...z)<-3.9);assert.ok(Math.max(...z)>55);assert.equal(hull.length/9,40);}
 assert.equal(volumeNaturalShadowHull(p,{kind:'belt'}).length,0);
});
