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

import {volumeRootedBillboard,CAVE_SUPPORT_DEPTH_LIMIT} from './volume-depth-billboards.js';
import {vnorm,vadd,vscale,vlength} from '../shared/simulation/planet-volume.js';
import {planetScreenRay} from '../shared/simulation/planet-camera.js';
test('support depth follows slope across screen rays without changing outward screen geometry or penetrating independent foreground',()=>{
 const p=[0,0,3000],frame=planetTangentBasis(p),normal=vnorm([.35,.65,1]);let corrected=0;
 for(const pitch of [.52,.78,1.48])for(const yaw of [0,Math.PI/2,Math.PI,3*Math.PI/2]){
  const cam=makePlanetCamera(p,frame,{yaw,pitch,perspective:.16,distance:580}),q=volumeRootedBillboard(cam,p,normal);assert.equal(q.length,24*6);
  for(let i=0;i<q.length;i+=6){const pos=Array.from(q.subarray(i,i+3)),bias=q[i+5],xy=projectPlanetPoint(cam,pos),ray=planetScreenRay(cam,xy.x,xy.y),proxy=vadd(pos,vscale(ray.direction,-bias/vdot(ray.direction,cam.view)));
   assert.ok(Math.abs(bias)<=CAVE_SUPPORT_DEPTH_LIMIT+.001);const projected=projectPlanetPoint(cam,proxy);assert.ok(Math.abs(projected.x-xy.x)<.001&&Math.abs(projected.y-xy.y)<.001,'depth correction never slides the picture');
   {const y=CAVE_ART_BOUNDS.top+(CAVE_ART_BOUNDS.bottom-CAVE_ART_BOUNDS.top)*q[i+4],physical=-Math.min(30,Math.max(0,-y))*vdot(vnorm(p),cam.view),contact=bias-physical;assert.ok(contact>=-.002&&contact<=4.002,'only bounded root contact beyond actual physical height');if(bias>.01)corrected++;}
  }
 }
 assert.ok(corrected>35,'many actual slope-facing vertices corrected');
});
import {volumePhysicalCaveBillboard,volumeCaveBillboardEyeFade,volumeCaveBillboardProjection} from './volume-depth-billboards.js';
test('physical cave flora stands on the same upright world support through every camera angle, with no synthetic depth shove',()=>{
 const p=[240,180,2850],up=vnorm(p),frame=planetTangentBasis(p),base={left:-26,right:26,top:-34,bottom:9};
 for(const yaw of [0,.5,1.3,2.4,3.8,5.1])for(const pitch of [-.8,-.4,0,.4,.8,1.18]){
  const c={...makePlanetCamera(p,frame,{yaw,pitch,distance:85,perspective:1}),physicalDolly:true},quad=volumePhysicalCaveBillboard(c,p,base);
  assert.deepEqual(volumeRootedBillboard(c,p,up,base),quad);
  for(let i=0;i<quad.length;i+=6){
   const q=Array.from(quad.subarray(i,i+3)),dy=base.top+quad[i+4]*(base.bottom-base.top),dx=base.left+quad[i+3]*(base.right-base.left),off=vsub(q,p);
   assert.ok(Math.abs(vdot(off,up)-(1.8-dy))<.001,'actual height does not rotate into the ground');
   assert.ok(Math.abs(vlength(vsub(off,vscale(up,vdot(off,up))))-Math.abs(dx))<.001,'width remains on the physical tangent');
   assert.equal(quad[i+5],0,'no artificial wall-crossing bias in physical view');
  }
  assert.ok(volumeCaveBillboardProjection(c,p));
 }
});
test('camera collision with decorative flora fades continuously before a near-plane crossing and does not change ordinary top-view opacity',()=>{
 const p=[0,0,2920],frame=planetTangentBasis(p),c={...makePlanetCamera(p,frame,{yaw:0,pitch:.6,distance:120,perspective:1}),physicalDolly:true};
 let previous=1,maxStep=0;
 for(let d=60;d>=0;d-=.25){const eye=vadd(vadd(p,vscale(frame.up,15)),vscale(frame.right,d)),probe={...c,eye};const alpha=volumeCaveBillboardEyeFade(probe,p);assert.ok(alpha<=previous+1e-8);maxStep=Math.max(maxStep,previous-alpha);previous=alpha;}
 assert.equal(previous,0);assert.ok(maxStep<.02);assert.equal(volumeCaveBillboardEyeFade({...c,physicalDolly:false,eye:p},p),1);
});
