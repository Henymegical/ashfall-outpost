import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makePlanetCamera,planetTangentBasis,projectPlanetPoint} from '../shared/simulation/planet-camera.js';
import {createPlanetVolume,vnorm,vlength} from '../shared/simulation/planet-volume.js';
import {volumeSurfaceSpriteDepth,encodeVolumeSpriteDepth,volumeSurfaceSupportNormal} from './volume-surface-depth.js';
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
