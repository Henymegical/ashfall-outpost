import test from 'node:test';
import assert from 'node:assert/strict';
import {projectVolumeModelVertex,volumeBuildingProjection} from './volume-building-projection.js';
import {projectedVolumeModelTriangles,projectedVolumeModelBounds,volumeModelBoundsMayOverlap} from './volume-model-projection-cache.js';
import {buildingMeshModel,buildingMechanismModel} from './building-mesh-models.js';
import {makePlanetCamera,planetTangentBasis} from '../shared/simulation/planet-camera.js';
const old=(v,p,z)=>{const a=[];for(let i=0;i<v.length;i+=21){const q=[];for(let j=i;j<i+21;j+=7)q.push(projectVolumeModelVertex(p,[v[j],v[j+1],v[j+2]+z]));a.push({p:q,l:Math.min(...q.map(x=>x[0])),r:Math.max(...q.map(x=>x[0])),t:Math.min(...q.map(x=>x[1])),b:Math.max(...q.map(x=>x[1]))});}return a;};
test('direct model unique-coordinate projection is exactly the original triangle packet through mixed lenses and animation',()=>{
 const point=[0,0,3072],frame=planetTangentBasis(point),axes={chartX:frame.right,chartY:frame.forward,up:frame.up};
 let comparisons=0;
 for(const [kind,w,h] of [['crate',64,32],['furnace',64,64],['assembler',64,64],['relay',96,96],['medbay',64,64],['missionyard',128,128]]){
  const vertices=buildingMeshModel(kind,w,h,{dir:0}).vertices;
  for(let i=0;i<32;i++){
   const camera=makePlanetCamera(point,frame,{yaw:i*.23,pitch:.10+(i%11)*.12,distance:[300,580,1050][i%3],perspective:[.16,.5,1][i%3]}),projection=volumeBuildingProjection(camera,point,axes);
   const detail=buildingMechanismModel(kind,w,h,0,{active:true,time:i*90,progress:(i%11)/11})?.vertices??new Float32Array();
   const base=old(vertices,projection,0),dyn=old(detail,projection,0),bounds=projectedVolumeModelBounds(vertices,detail,projection,0);
   assert.deepEqual(projectedVolumeModelTriangles(vertices,projection,0,true),base);assert.deepEqual(projectedVolumeModelTriangles(detail,projection,0,false),dyn);
   if(bounds)for(const t of [...base,...dyn]){assert.ok(t.l>=bounds.l&&t.r<=bounds.r&&t.t>=bounds.t&&t.b<=bounds.b);assert.ok(volumeModelBoundsMayOverlap(bounds,t.l,t.r,t.t,t.b));}
   comparisons+=base.length+dyn.length;
  }
 }
 assert.ok(comparisons>1000);
});
test('bounds decline the fast reject whenever the model can cross the eye plane',()=>{
 const model=buildingMeshModel('crate',64,32,{dir:0}).vertices,physical={x:[1,0,0],y:[0,1,1],w:[1,0,0]};
 assert.equal(projectedVolumeModelBounds(model,null,physical,0),null);
 assert.ok(volumeModelBoundsMayOverlap(null,1e9,1e9+1,1e9,1e9+1));
});
