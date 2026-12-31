import test from 'node:test';
import assert from 'node:assert/strict';
import {volumeBillboardQuad,CAVE_ART_BOUNDS} from './volume-depth-billboards.js';
import {makePlanetCamera,planetTangentBasis,projectPlanetPoint} from '../shared/simulation/planet-camera.js';
import {vdot,vnorm,vsub} from '../shared/simulation/planet-volume.js';
test('flora quad is radial, uses the terrain camera depth and stable upright texture dimensions',()=>{
 const point=[75,80,3000],frame=planetTangentBasis(point);
 for(const yaw of [0,Math.PI/2,Math.PI,3*Math.PI/2]){
  const cam=makePlanetCamera(point,frame,{yaw,pitch:Math.PI/3,perspective:.16,distance:580});
  const data=volumeBillboardQuad(cam,point),read=i=>Array.from(data.subarray(i*5,i*5+3));
  assert.equal(data.length,30);
  const a=read(0),b=read(2),c=read(1),qa=projectPlanetPoint(cam,a),qb=projectPlanetPoint(cam,b),qc=projectPlanetPoint(cam,c);
  assert.ok(qa.x<qb.x&&qa.y<qc.y);
  assert.ok(Math.abs(vdot(vnorm(point),vsub(a,b)))<.001,'horizontal art axis lies on actual tangent');
  assert.ok(vdot(vnorm(vsub(a,c)),vnorm(point))>.9999,'vertical art follows local gravity');
  assert.ok(qa.z<qc.z,'upper pixels physically closer to overhead camera');
  const base=projectPlanetPoint(cam,point);
  assert.ok(Math.abs(qb.x-qa.x-(CAVE_ART_BOUNDS.right-CAVE_ART_BOUNDS.left)*base.scale)<8);
 }
});
