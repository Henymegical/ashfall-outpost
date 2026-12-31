import {test} from 'node:test';import assert from 'node:assert/strict';
import {createPlanetVolume,planetSurfaceRadius,vscale,vnorm,vlength,vdot,vsub} from '../shared/simulation/planet-volume.js';
import {volumeShadowGeometry,VOLUME_SUN} from './volume-shadow-geometry.js';
test('world shadow vertices conform to radial relief, and the long shadow extends away from the terrain sun',()=>{
 const w=createPlanetVolume(7),up=[0,0,1],p=vscale(up,planetSurfaceRadius(w,up));const shapes=volumeShadowGeometry(w,p,32,32,64);
 assert.equal(shapes.length,4);for(const shape of shapes)for(const q of shape.points)assert.ok(Math.abs(vlength(q)-planetSurfaceRadius(w,vnorm(q))-.45)<1e-6);
 const centroid=shapes[0].points.reduce((a,b)=>a.map((v,i)=>v+b[i]/12),[0,0,0]);assert.ok(vdot(vsub(centroid,p),VOLUME_SUN)<0);
 const night=vscale([0,0,-1],planetSurfaceRadius(w,[0,0,-1]));assert.equal(volumeShadowGeometry(w,night,32,32,64).length,2);
});
