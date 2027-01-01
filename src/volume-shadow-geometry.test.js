import {test} from 'node:test';import assert from 'node:assert/strict';
import {createPlanetVolume,planetSurfaceRadius,vscale,vnorm,vlength,vdot,vsub} from '../shared/simulation/planet-volume.js';
import {volumeShadowGeometry,volumeShadowProjector,VOLUME_SUN} from './volume-shadow-geometry.js';
import {makePlanetCamera,planetTangentBasis,projectPlanetPoint} from '../shared/simulation/planet-camera.js';
test('world shadow vertices conform to radial relief, and the long shadow extends away from the terrain sun',()=>{
 const w=createPlanetVolume(7),up=[0,0,1],p=vscale(up,planetSurfaceRadius(w,up));const shapes=volumeShadowGeometry(w,p,32,32,64);
 assert.equal(shapes.length,4);for(const shape of shapes)for(const q of shape.points)assert.ok(Math.abs(vlength(q)-planetSurfaceRadius(w,vnorm(q))-.45)<1e-6);
 const centroid=shapes[0].points.reduce((a,b)=>a.map((v,i)=>v+b[i]/12),[0,0,0]);assert.ok(vdot(vsub(centroid,p),VOLUME_SUN)<0);
 const night=vscale([0,0,-1],planetSurfaceRadius(w,[0,0,-1]));assert.equal(volumeShadowGeometry(w,night,32,32,64).length,2);
});


test('contact decal batch projection is exactly the general camera projection, including clipping',()=>{
 const world=createPlanetVolume(7),point=[0,0,planetSurfaceRadius(world,[0,0,1])],shape=volumeShadowGeometry(world,point,32,32,0)[0];for(const ratio of [0,.16,1])for(const pitch of [.16,.78,1.42])for(const yaw of [-2,0,2]){const camera=makePlanetCamera(point,planetTangentBasis(point),{yaw,pitch,perspective:ratio,distance:580,width:1920,height:1080});const actual=volumeShadowProjector(camera)(shape.points),expected=shape.points.map(p=>projectPlanetPoint(camera,p));assert.ok(actual);for(let i=0;i<actual.length;i++){assert.ok(Math.abs(actual[i].x-expected[i].x)<1e-8);assert.ok(Math.abs(actual[i].y-expected[i].y)<1e-8);}assert.equal(volumeShadowProjector(camera)([camera.eye]),null);}
});
