import test from 'node:test';
import assert from 'node:assert/strict';
import {PLANET_FACES,PLANET_FACE_SIZE,PLANET_RADIUS,chartRadial,canonicalChart,chartCell,nextChartCell,cellKey,spherePoint,planetDistance,tangentFrame,walkSphere,sphericalRelief,radialGravity,caveRadialPoint,dot3} from './planet-sphere.js';
const near=(a,b,n=1e-7)=>Math.abs(a-b)<n;
test('all six spherical charts represent the same physical seam without duplicate cell keys',()=>{
 const size=PLANET_FACE_SIZE;
 for(const face of PLANET_FACES)for(const edge of [0,size])for(const offset of [1,32,12800,size/2,size-1]){
  for(const [x,y] of [[edge,offset],[offset,edge]]){
   const n=chartRadial(face.id,x,y),c=canonicalChart(n),v=chartRadial(c.face,c.x,c.y);
   assert.ok(planetDistance(n,v)<1e-6);assert.ok(near(sphericalRelief(n,8237),sphericalRelief(v,8237)));
   assert.equal(cellKey(chartCell(n)),cellKey(chartCell(v)));
  }
 }
 for(const face of PLANET_FACES)for(const address of [{face:face.id,i:0,j:791},{face:face.id,i:2047,j:970},{face:face.id,i:563,j:0},{face:face.id,i:692,j:2047}]){
  const next=nextChartCell(address,address.i===0?-1:address.i===2047?1:0,address.j===0?-1:address.j===2047?1:0);
  assert.notEqual(next.face,address.face);
  const a=chartRadial(address.face,address.i*32+16,address.j*32+16),b=chartRadial(next.face,next.i*32+16,next.j*32+16);
  assert.ok(planetDistance(a,b)<50);
 }
});
test('geodesic traversal passes all meridians, poles and returns without position teleport',()=>{
 for(const radial of [[1,0,0],[.4,.8,.2],[0,0,1]]){
  const start=tangentFrame(radial),distance=2*Math.PI*PLANET_RADIUS,steps=2048,faces=new Set();let frame=start;
  for(let i=0;i<steps;i++){
   const prev=frame;frame=walkSphere(frame,0,distance/steps);
   faces.add(canonicalChart(frame.up).face);
   assert.ok(near(planetDistance(prev.up,frame.up),distance/steps,1e-6));assert.ok(near(dot3(frame.up,frame.forward),0));
  }
  assert.ok(faces.size>=4);assert.ok(planetDistance(start.up,frame.up)<1e-6);
  assert.ok(dot3(start.forward,frame.forward)>1-1e-10);
 }
});
test('gravity and cave depths point to planet centre at every chart',()=>{
 for(const face of PLANET_FACES){
  const n=chartRadial(face.id,13000,21000),h=sphericalRelief(n,17),surface=spherePoint(n,h),depth=caveRadialPoint(n,h,400),g=radialGravity(depth);
  assert.ok(near(Math.hypot(...surface)-Math.hypot(...depth),400));
  assert.ok(dot3(n,g)<-9.809999);assert.ok(near(Math.hypot(...g),9.81));
 }
});

test('neighbor chart streaming includes both sides of an edge and bounds memory',async()=>{
 const {localPlanetCells,pointsOnChart,stablePlanetHash}=await import('./planet-sphere.js');
 const n=chartRadial('px',PLANET_FACE_SIZE-6,PLANET_FACE_SIZE/2);
 const cells=localPlanetCells(n,{cell:64,span:800});
 assert.ok(cells.length<1400);assert.ok(new Set(cells.map(cellKey)).size===cells.length);
 assert.ok(new Set(cells.map(c=>c.face)).size===2);
 assert.ok(pointsOnChart(n,'py').x<0);
 assert.equal(stablePlanetHash(cells[0],42),stablePlanetHash({...cells[0]},42));
});
