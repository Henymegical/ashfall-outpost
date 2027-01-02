import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makePlanetCamera,planetTangentBasis,projectPlanetPoint,planetScreenRay} from '../shared/simulation/planet-camera.js';
import {createPlanetVolume,vnorm,vlength,vadd,vsub,vscale,vdot,terraformVolumeSurface,planetSurfaceRadius} from '../shared/simulation/planet-volume.js';
import {volumeSurfaceSpriteDepth,encodeVolumeSpriteDepth,volumeSurfaceSupportNormal,encodeVolumeGraphicsDepth,volumeCameraActorVisible} from './volume-surface-depth.js';
test('packed sprite vertex retains independent fog and physical depth in float32',()=>{
 const frame=planetTangentBasis([0,0,3072]);
 for(const near of [3,-1552]){const c=makePlanetCamera([0,0,3072],frame,{near,perspective:.16,distance:580});
  for(const z of [c.near+.04,50,400,900,1300,c.far-.04])for(const fog of [0,.17,.5,.92,1]){
   const f=Math.fround(encodeVolumeSpriteDepth(c,z,fog)),decoded=(f-Math.floor(f))*(c.far-c.near)+c.near;
   assert.ok(Math.abs((Math.floor(f)-16)/255-fog)<=.5/255+.00001);
   assert.ok(Math.abs(decoded-z)<.25);
  }
 }
});
test('support depth adjustment stays bounded at all four natural camera yaws and freely tilted angles',()=>{
 const world=createPlanetVolume(7),point=[-15.69,298.13,3012.71],normal=volumeSurfaceSupportNormal(world,point);
 assert.ok(Math.abs(vlength(normal)-1)<1e-6);
 for(const pitch of [Math.PI/4,.18,Math.PI/2-.02])for(let i=0;i<4;i++){const c=makePlanetCamera([0,0,3072],planetTangentBasis([0,0,3072]),{yaw:-Math.PI/6+i*Math.PI/2,pitch,perspective:.16,distance:580}),q=projectPlanetPoint(c,point);
  assert.ok(q);
  for(const x of [-16,0,16])for(const y of [-44,-18,0,12]){
   const z=volumeSurfaceSpriteDepth(c,point,normal,x,y);
   assert.ok(Number.isFinite(z)&&z>=c.near&&z<=q.z&&q.z-z<16);
  }
 }
});

test('procedural graphics depth is disjoint from sprite fog and retains world depth',()=>{
 const frame=planetTangentBasis([0,0,3072]);
 for(const near of [3,-1552]){const c=makePlanetCamera([0,0,3072],frame,{near,perspective:.16,distance:580});
  for(const z of [c.near+.04,50,400,900,1300,c.far-.04]){
   const f=Math.fround(encodeVolumeGraphicsDepth(c,z)),decoded=(f-320)*(c.far-c.near)+c.near;
   assert.ok(f>320&&f<321&&f>encodeVolumeSpriteDepth(c,z,1));
   assert.ok(Math.abs(decoded-z)<.35);
  }
 }
});

import {createMatch,addPlayer} from '../shared/simulation/match.js';
import {volumeUnitCenter} from '../shared/simulation/volume-grid.js';
test('camera-facing procedural fauna interaction respects actual raised terrain and returns after orbit',()=>{
 const match=createMatch(0,7,{volume:true}),a=addPlayer(match,'local').volumeActor,w=match.volumeWorld,foot=volumeUnitCenter(w,{x:3328,y:3168,w:32,h:32},{accurate:true}),point=vadd(foot,vscale(vnorm(foot),2.3));
 const opts={pitch:Math.PI/4,distance:580,perspective:.16,zoom:1,width:1280,height:800},camera=makePlanetCamera(a.position,a.frame,{...opts,yaw:Math.PI/3}),q=projectPlanetPoint(camera,point),ray=planetScreenRay(camera,q.x,q.y),up=vnorm(point),along=vnorm(vsub(ray.direction,vscale(up,vdot(ray.direction,up)))),n=vnorm(vsub(point,vscale(along,36))),center=vscale(n,planetSurfaceRadius(w,n));
 for(let i=0;i<4;i++)assert.ok(terraformVolumeSurface(w,center,vlength(center)+57,24,100000,{regolith:true}).changed>0);
 const opposite=makePlanetCamera(a.position,a.frame,{...opts,yaw:Math.PI/3+Math.PI});
 assert.equal(volumeCameraActorVisible(w,camera,point),false);
 assert.equal(volumeCameraActorVisible(w,opposite,point),true);
});

test('moving fauna cosmetic support recovers shallow embedded feet without changing authoritative coordinate or defeating distant ridge',async()=>{
 const {volumeFaunaVisualSupport,createVolumeFaunaDepthProjector}=await import('./volume-surface-depth.js');const {sampleVolumeDensity}=await import('../shared/simulation/planet-volume.js');const world=createPlanetVolume(7),point=[436.6011493109116,103.13888889837314,3083.0345516365437],copy=[...point],lifted=volumeFaunaVisualSupport(world,point);assert.deepEqual(point,copy);assert.ok(sampleVolumeDensity(world,lifted)<=-2.1);assert.ok(vlength(vsub(lifted,point))<=18);const far=vadd(point,vscale(vnorm(point),40));assert.deepEqual(volumeFaunaVisualSupport(world,far),far);const c=makePlanetCamera([0,0,3072],planetTangentBasis([0,0,3072]),{yaw:Math.PI/4,pitch:.7,distance:580,perspective:.16}),normal=volumeSurfaceSupportNormal(world,lifted),q=projectPlanetPoint(c,lifted),depth=createVolumeFaunaDepthProjector(c,lifted,normal,11);for(const x of [-25,0,25])for(const y of [-30,-10,4])assert.ok(q.z-depth(x,y)<24);
});

test('explorer overhead depth follows actual body height rather than hiding the upper rows in its own support',async()=>{
 const {createVolumeHumanDepthProjector,createVolumeFaunaDepthProjector}=await import('./volume-surface-depth.js'),p=[0,0,3072],frame=planetTangentBasis(p),c=makePlanetCamera(p,frame,{pitch:Math.PI*17/36,perspective:.16,distance:580}),q=projectPlanetPoint(c,p),old=createVolumeFaunaDepthProjector(c,p,vnorm(p),9),human=createVolumeHumanDepthProjector(c,p,vnorm(p),9,30);
 assert.ok(human(0,-29)<old(0,-29)-15);assert.ok(Math.abs(human(0,-29)-(q.z+29*vdot(c.view,frame.up)-4.5))<1e-8);
 assert.ok(human(0,0)<=q.z&&q.z-human(0,0)<20);assert.ok(human(0,-40)>=q.z-35);
});

test('rooted vegetation crown uses real vertical depth without extending below feet',async()=>{
 const {createVolumeRootedDepthProjector,createVolumeSurfaceDepthProjector}=await import('./volume-surface-depth.js');const p=[0,0,3072],frame=planetTangentBasis(p),c=makePlanetCamera(p,frame,{pitch:Math.PI*17/36,yaw:0,distance:580,perspective:.16}),base=createVolumeSurfaceDepthProjector(c,p,frame.up),rooted=createVolumeRootedDepthProjector(c,p,frame.up,38);assert.ok(rooted(0,-35)<base(0,-35)-20);assert.ok(Math.abs(rooted(0,0)-base(0,0))<3);assert.ok(rooted(0,-80)>=rooted(0,-38)-.01);
});

test('opaque depth fast path is limited to complete physical full chunks, never far shells or camera apertures',async()=>{
 const {volumeOpaqueDepthEligible,volumeOpaqueDepthShaderSources,volumeSurfaceDepthShaderSources}=await import('./volume-surface-depth.js'),inactive={center:[0,0,0,0]};
 for(const cut of [0,.001,.059])assert.equal(volumeOpaqueDepthEligible(0,cut,null,inactive,null),true);
 for(const cut of [.06,.12,.94])assert.equal(volumeOpaqueDepthEligible(0,cut,null,inactive,null),false);
 for(const mode of [1,2,3])assert.equal(volumeOpaqueDepthEligible(mode,0,null,inactive,null),false);
 assert.equal(volumeOpaqueDepthEligible(0,0,{},inactive,null),false);
 assert.equal(volumeOpaqueDepthEligible(0,0,null,{center:[0,0,0,40]},null),false);
 assert.equal(volumeOpaqueDepthEligible(0,0,null,inactive,{side:19}),false);
 const opaque=volumeOpaqueDepthShaderSources(),general=volumeSurfaceDepthShaderSources();assert.equal(opaque.vertex,general.vertex);assert.ok(!opaque.fragment.includes('discard')&&!opaque.fragment.includes('texture2D'));
});
