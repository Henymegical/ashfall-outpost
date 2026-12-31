import test from 'node:test';
import assert from 'node:assert/strict';
import {volumeBillboardQuad,CAVE_ART_BOUNDS} from './volume-depth-billboards.js';
import {makePlanetCamera,planetTangentBasis,projectPlanetPoint} from '../shared/simulation/planet-camera.js';
import {vdot,vsub} from '../shared/simulation/planet-volume.js';
test('billboard faces the actual camera at every yaw and overhead pitch while keeping a world depth anchor',()=>{
 const point=[75,80,3000],frame=planetTangentBasis(point);
 for(const pitch of [.08,Math.PI/4,Math.PI/3,Math.PI/2-.001])for(const yaw of [0,Math.PI/2,Math.PI,3*Math.PI/2]){
  const cam=makePlanetCamera(point,frame,{yaw,pitch,perspective:.16,distance:580});
  const data=volumeBillboardQuad(cam,point),read=i=>Array.from(data.subarray(i*5,i*5+3));
  assert.equal(data.length,30);
  const a=read(0),b=read(2),c=read(1),qa=projectPlanetPoint(cam,a),qb=projectPlanetPoint(cam,b),qc=projectPlanetPoint(cam,c);
  assert.ok(qa.x<qb.x&&qa.y<qc.y);
  assert.ok(Math.abs(vdot(cam.view,vsub(a,b)))<.001&&Math.abs(vdot(cam.view,vsub(a,c)))<.001,'camera facing plane');
  assert.ok(Math.abs(qa.z-qc.z)<.001,'stable physical depth anchor for all pixels, compared to terrain depth');
  assert.ok(Math.abs(qb.x-qa.x-(CAVE_ART_BOUNDS.right-CAVE_ART_BOUNDS.left)*qa.scale)<.002);
  assert.ok(Math.abs(qc.y-qa.y-(CAVE_ART_BOUNDS.bottom-CAVE_ART_BOUNDS.top)*qa.scale)<.002,'no thin stripes looking down');
 }
});
