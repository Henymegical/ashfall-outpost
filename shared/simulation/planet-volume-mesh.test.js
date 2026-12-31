import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlanetVolume,sampleVolumeDensity,VOLUME_RADIUS,planetSurfaceRadius,vnorm,vscale,vsub,vdot} from './planet-volume.js';
import {meshVolumeChunk,raycastVolume} from './planet-volume-mesh.js';
import {planetTangentBasis,makePlanetCamera,projectPlanetPoint,planetScreenRay} from './planet-camera.js';
test('the real surface mesh and collision sampler use identical tetrahedral density at every generated vertex',()=>{
 const w=createPlanetVolume(7),m=meshVolumeChunk(w,'0:0:11');assert.ok(m.triangles>0);assert.equal(m.positions.length,m.triangles*9);assert.equal(m.normals.length,m.positions.length);
 let max=0;for(let i=0;i<m.positions.length;i+=3){const p=[...m.positions.slice(i,i+3)];max=Math.max(max,Math.abs(sampleVolumeDensity(w,p)));assert.ok(Math.abs(Math.hypot(...m.normals.slice(i,i+3))-1)<1e-5);}
 assert.ok(max<.025,'mesh and physical collision agree: '+max);
 const ray=raycastVolume(w,[0,0,VOLUME_RADIUS+300],[0,0,-1],500);assert.ok(ray);assert.ok(Math.abs(ray.point[2]-VOLUME_RADIUS)<.05);assert.ok(ray.normal[2]>.9);
});
test('perspective radial camera actually shows curvature at distance and its screen ray selects the physical surface',()=>{
 const w=createPlanetVolume(7),n=[0,0,1],p=[0,0,VOLUME_RADIUS],frame=planetTangentBasis(n,[1,0,0]),camera=makePlanetCamera(p,frame,{distance:470,pitch:.65,width:1280,height:800});
 const angle=1000/VOLUME_RADIUS,farRadial=[Math.sin(angle),0,Math.cos(angle)],far=vscale(farRadial,planetSurfaceRadius(w,farRadial)),flat=[1000,0,VOLUME_RADIUS];
 assert.ok(vdot(vsub(far,p),n)<-100,'actual sphere sag');
 const a=projectPlanetPoint(camera,far),b=projectPlanetPoint(camera,flat);assert.ok(a&&b&&Math.abs(a.y-b.y)>25,'curvature is visible in perspective');
 const center=planetScreenRay(camera,640,400),hit=raycastVolume(w,center.origin,center.direction,1500);assert.ok(hit);assert.ok(Math.abs(sampleVolumeDensity(w,hit.point))<.1);
});
