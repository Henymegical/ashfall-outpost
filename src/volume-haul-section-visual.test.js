import test from 'node:test';import assert from 'node:assert/strict';
import {volumeHaulCableVisibleSegments,volumeHaulCableSectionMesh,volumeHaulCableMesh} from './volume-haul-visual.js';
test('cable crossing black cutaway pocket keeps only exposed physical subsegments',()=>{
 const points=[[0,0,2900],[72,0,2900]],visible=p=>p[0]<27||p[0]>45,old=volumeHaulCableMesh(points),r=volumeHaulCableVisibleSegments(points,visible);
 assert.ok(old.vertices.length>0&&r.segments.length>=2);for(const [a,b] of r.segments){assert.ok(visible(a)&&visible(b)&&visible(a.map((x,i)=>(x+b[i])/2)));assert.ok(Math.hypot(...a.map((x,i)=>x-b[i]))<=12.001);}
 assert.ok(volumeHaulCableSectionMesh(r.segments).vertices.length>0);assert.deepEqual(points,[[0,0,2900],[72,0,2900]]);
});
