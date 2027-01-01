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
test('Exostratum isometric framing preserves the familiar 45-degree look, slight real curvature and correct cursor rays',()=>{
 const w=createPlanetVolume(7),p=[0,0,VOLUME_RADIUS],frame=planetTangentBasis(p,[1,0,0]),camera=makePlanetCamera(p,frame,{distance:580,pitch:Math.PI/4,perspective:.16,width:1280,height:800});
 const center=projectPlanetPoint(camera,p),side=projectPlanetPoint(camera,[0,100,VOLUME_RADIUS]),far=projectPlanetPoint(camera,[100,0,VOLUME_RADIUS]);
 assert.ok(Math.abs((center.y-far.y)/Math.abs(side.x-center.x)-Math.SQRT1_2)<.06);
 assert.ok(Math.abs(side.scale-far.scale)/side.scale<.06);
 const worldPoint=vscale(vnorm([.05,.03,1]),planetSurfaceRadius(w,[.05,.03,1])),q=projectPlanetPoint(camera,worldPoint),ray=planetScreenRay(camera,q.x,q.y);
 const hit=raycastVolume(w,ray.origin,ray.direction,1800);assert.ok(hit);assert.ok(Math.hypot(...vsub(hit.point,worldPoint))<3);
 const curved=vscale(vnorm([.25,0,1]),planetSurfaceRadius(w,[.25,0,1])),flat=[curved[0],0,VOLUME_RADIUS];assert.ok(Math.abs(projectPlanetPoint(camera,curved).y-projectPlanetPoint(camera,flat).y)>24);
});
test('optical zoom scales all projected terrain points and authored objects uniformly without altering their perspective',()=>{
 const p=[0,0,VOLUME_RADIUS],frame=planetTangentBasis(p,[1,0,0]),params={distance:580,pitch:Math.PI/4,perspective:.16,width:1280,height:800};
 const base=makePlanetCamera(p,frame,params);
 for(const zoom of [.5,.8,1.6,2.1]){const camera=makePlanetCamera(p,frame,{...params,zoom});assert.deepEqual(camera.eye,base.eye);
  for(const point of [[0,0,VOLUME_RADIUS],[280,-150,VOLUME_RADIUS-20],[-170,220,VOLUME_RADIUS+50]]){
   const a=projectPlanetPoint(base,point),b=projectPlanetPoint(camera,point);
   assert.ok(Math.abs((b.x-640)-(a.x-640)*zoom)<1e-8);
   assert.ok(Math.abs((b.y-400)-(a.y-400)*zoom)<1e-8);
   assert.ok(Math.abs(b.scale-a.scale*zoom)<1e-8);
   const ray=planetScreenRay(camera,b.x,b.y),direction=vsub(point,ray.origin);assert.ok(vdot(vnorm(direction),ray.direction)>.999999);
  }
 }
});
test('a standing physical heading shows face, sides and back as the camera orbits, without rotating the body',async()=>{
 const {projectPlanetFacing}=await import('./planet-camera.js'),{createVolumePlayer,orientVolumePlayer}=await import('./planet-volume-player.js');
 const w=createPlanetVolume(7),actor=createVolumePlayer(w),heading=[1,0,0];orientVolumePlayer(actor,heading);
 const points=[];for(let i=0;i<4;i++){const c=makePlanetCamera(actor.position,actor.frame,{yaw:i*Math.PI/2, pitch:Math.PI/4,distance:580,perspective:.16});points.push(projectPlanetFacing(c,actor.position,actor.facingWorld));}
 assert.ok(points[0].y<-.95&&points[2].y>.95);assert.ok(Math.abs(points[1].x)>.95&&Math.abs(points[3].x)>.95);assert.ok(points[1].x*points[3].x<0);
 assert.deepEqual(actor.facingWorld,heading);
});
