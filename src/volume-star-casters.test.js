import {test} from 'node:test';
import assert from 'node:assert/strict';
import {volumeNaturalShadowHull} from './volume-star-casters.js';
import {vsub,vdot,vnorm} from '../shared/simulation/planet-volume.js';
test('all low-poly natural shadow hulls attach to real surface rather than floating above it',()=>{
 const p=[240,110,3040],n=vnorm(p);
 for(const kind of ['tree','crystal','rock']){const hull=volumeNaturalShadowHull(p,{kind,w:64,artHeight:48}),z=[];for(let i=0;i<hull.length;i+=3)z.push(vdot(vsub(hull.slice(i,i+3),p),n));assert.ok(Math.min(...z)<-3.9);assert.ok(Math.max(...z)>55);assert.equal(hull.length/9,40);}
 assert.equal(volumeNaturalShadowHull(p,{kind:'belt'}).length,0);
});

import {createVolumeStarCasters} from './volume-star-casters.js';
import {buildingMeshModel} from './building-mesh-models.js';
import {volumeModelPoint} from './volume-building-projection.js';
import {volumeChartAxes} from './volume-chart-art.js';
import {createPlanetVolume,vlength,vadd,vscale} from '../shared/simulation/planet-volume.js';
import {volumeUnitCenter} from '../shared/simulation/volume-grid.js';
import {unit} from '../shared/simulation/factory.js';
import {volumeSurfaceProps} from '../shared/simulation/volume-surface.js';
test('cached caster geometry exactly matches a cold rebuild across selection and physical ground edits',()=>{
 const world=createPlanetVolume(1313),at=[0,0,3072],units=[unit('machine',3072,3072),unit('furnace',3136,3072),unit('crate',3168,3104)].map(p=>({...p,volumeGrid:true})),nature=volumeSurfaceProps(world,at,new Map(),1000);
 const anchors=new Map(),anchor=p=>anchors.get(p)??(p.volumeApprox??=volumeUnitCenter(world,p,{accurate:true})),axes=(p,point)=>volumeChartAxes(world,p,point);
 for(const p of nature)p.volumeApprox??=volumeUnitCenter(world,p);
 const reference=(pos)=>{const a=units.filter(p=>p.hp!==0&&p.kind!=='belt'&&p.kind!=='deposit').map(p=>({p,point:p.volumeApprox??anchor(p)})).filter(({point})=>vlength(vsub(point,pos))<1050).sort((a,b)=>vlength(vsub(a.point,pos))-vlength(vsub(b.point,pos))).slice(0,160),b=nature.filter(p=>p.hp!==0&&['tree','crystal','rock'].includes(p.kind)&&p.volumeApprox).map(p=>({p,point:p.volumeApprox})).filter(({point})=>vlength(vsub(point,pos))<800).sort((a,b)=>vlength(vsub(a.point,pos))-vlength(vsub(b.point,pos))).slice(0,200),stable=(a,b)=>a.p.x-b.p.x||a.p.y-b.p.y||a.p.kind.localeCompare(b.p.kind);a.sort(stable);b.sort(stable);const vertices=[];for(const {p} of a){const point=anchor(p),basis=axes(p,point),model=buildingMeshModel(p.kind,p.w,p.h,{bodyDir:p.dir});for(let i=0;i<model.vertices.length;i+=7)vertices.push(...volumeModelPoint(point,basis,model.vertices.subarray(i,i+3)));}for(const {p} of b)volumeNaturalShadowHull(anchor(p),p,vertices);return new Float32Array(vertices);};
 const f=createVolumeStarCasters();const initial=f(0,at,units,nature,anchor,axes,0);assert.deepEqual(initial.positions,reference(at));
 const moved=[150,0,3072],next=f(700,moved,units,nature,anchor,axes,0);assert.deepEqual(next.positions,reference(moved));
 const prop=units[0],point=anchor(prop);anchors.set(prop,vadd(point,vscale(vnorm(point),-12)));prop.volumeGroundRevision=1;
 // A real geometry edit invalidates the 650 ms cache immediately, without recomputing unchanged meshes.
 const edited=f(701,moved,units,nature,anchor,axes,1);assert.ok(edited.revision>next.revision);assert.deepEqual(edited.positions,reference(moved));assert.notDeepEqual(edited.positions,next.positions);
 prop.dir=(prop.dir+1)%4;const rotated=f(1400,moved,units,nature,anchor,axes,1);assert.deepEqual(rotated.positions,reference(moved));
});
