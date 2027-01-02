import test from 'node:test';import assert from 'node:assert/strict';
import {volumeHaulCableVisibleSegments,volumeHaulCableSectionMesh,volumeHaulCableMesh} from './volume-haul-visual.js';
test('cable crossing black cutaway pocket keeps only exposed physical subsegments',()=>{
 const points=[[0,0,2900],[72,0,2900]],visible=p=>p[0]<27||p[0]>45,old=volumeHaulCableMesh(points),r=volumeHaulCableVisibleSegments(points,visible);
 assert.ok(old.vertices.length>0&&r.segments.length>=2);for(const [a,b] of r.segments){assert.ok(visible(a)&&visible(b)&&visible(a.map((x,i)=>(x+b[i])/2)));assert.ok(Math.hypot(...a.map((x,i)=>x-b[i]))<=12.001);}
 assert.ok(volumeHaulCableSectionMesh(r.segments).vertices.length>0);assert.deepEqual(points,[[0,0,2900],[72,0,2900]]);
});
import {volumeHaulCableSamples,volumeHaulCableVisibleSamples,sameVolumeHaulPoints,volumeHaulSectionNeedsRefresh,volumeHaulSectionSnapshot} from './volume-haul-visual.js';
test('physical orbit does not invalidate cable selection; actual installed geometry, actor motion and dev aperture do',()=>{
 const points=[[0,0,2900],[72,0,2900],[72,42,2890]],copy=points.map(p=>[...p]),samples=volumeHaulCableSamples(points),visible=p=>p[0]<27||p[0]>45;
 assert.deepEqual(volumeHaulCableVisibleSamples(samples,visible),volumeHaulCableVisibleSegments(points,visible));assert.ok(sameVolumeHaulPoints(copy,points));points[1][0]+=1;assert.ok(!sameVolumeHaulPoints(copy,points));assert.deepEqual(volumeHaulCableVisibleSamples(samples,visible),volumeHaulCableVisibleSegments(copy,visible));
 const actor=[0,0,2900],a={eye:[0,0,2930],view:[0,0,-1],interior:true},b={eye:[40,0,2900],view:[-1,0,0],interior:true},aperture={};const old=volumeHaulSectionSnapshot(a,actor,aperture,1);
 assert.equal(volumeHaulSectionNeedsRefresh(old,b,actor,{},1),false);assert.equal(volumeHaulSectionNeedsRefresh(old,b,actor,aperture,2),true);assert.equal(volumeHaulSectionNeedsRefresh(old,b,[5,0,2900],aperture,1),true);assert.equal(volumeHaulSectionNeedsRefresh(old,b,[.1,0,2900],aperture,1),true);
 const dev={...a,interior:false};assert.equal(volumeHaulSectionNeedsRefresh(old,dev,actor,aperture,null),true);const oldDev=volumeHaulSectionSnapshot(dev,actor,aperture,null);assert.equal(volumeHaulSectionNeedsRefresh(oldDev,dev,actor,{},null),true);assert.equal(volumeHaulSectionNeedsRefresh(oldDev,{...b,interior:false},actor,aperture,null),true);assert.equal(volumeHaulSectionNeedsRefresh(oldDev,dev,actor,aperture,null),false);
});
