import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlanetVolume,planetSurfaceRadius,vnorm,vlength,vadd,vscale,vsub,vdot} from '../shared/simulation/planet-volume.js';
import {planetTangentBasis} from '../shared/simulation/planet-camera.js';
import {physicalMouthRelief,mouthAwareFarMesh,farTerrainNormal,volumeMouthLodEdge} from './volume-mouth-lod.js';

test('distant mouth LOD follows real exposed floor instead of a smooth shell',()=>{
 const w=createPlanetVolume(7);let recessed=0,deepest=0;
 for(const m of w.entrances.slice(0,4)){
  const frame=planetTangentBasis(m.tunnel[1]);
  for(let x=-70;x<=70;x+=14)for(let y=-70;y<=70;y+=14){const n=vnorm(vadd(m.tunnel[1],vadd(vscale(frame.right,x),vscale(frame.forward,y)))),v=physicalMouthRelief(w,n),depth=planetSurfaceRadius(w,n)-vlength(v.p);if(v.inset>.15){recessed++;deepest=Math.max(deepest,depth);assert.ok(depth>12);}}
 }
 assert.ok(recessed>10&&deepest>35);const n=vnorm([0,0,-1]),f=physicalMouthRelief(w,n);assert.ok(vlength(f.p)>2800&&Number.isFinite(f.inset));
});
test('adaptive mesh stays finite and bounded while preserving physical mouth recesses',()=>{
 const w=createPlanetVolume(7),m=mouthAwareFarMesh(w,56,4);assert.ok(m.triangles>6*56*56*2&&m.triangles<80000);assert.ok(m.actualSamples>100&&m.coreCells>0);assert.ok(m.positions.every(Number.isFinite));assert.equal(m.colors.length,m.positions.length);assert.equal(m.normals.length,m.positions.length);
});

test('far terrain shading follows real relief rather than an unrelated radial sphere',()=>{const w=createPlanetVolume(512),points=Array.from({length:16},(_,i)=>vnorm([-.11+i*.012,.07,1])),normals=points.map(p=>farTerrainNormal(w,p));assert.ok(normals.every((n,i)=>Math.abs(vlength(n)-1)<1e-6&&vdot(n,points[i])>.5));assert.ok(normals.some((n,i)=>vdot(n,points[i])<.999));});

test('high-resolution mouth edges share the lower-resolution physical segment without T-junction holes',()=>{
 const w=createPlanetVolume(117167442),m=w.mouth,basis=planetTangentBasis(m.surface),points=Array.from({length:5},(_,i)=>physicalMouthRelief(w,vnorm(vadd(m.surface,vscale(basis.right,(i-2)*24)))));
 const sample=k=>points[k];
 for(let i=0;i<=8;i++){const high=volumeMouthLodEdge(i,8,4,sample);assert.equal(high,volumeMouthLodEdge(Math.floor(i/2),4,4,sample));}
 const coarse=[points[0],points[4]];for(let i=0;i<=8;i++)assert.equal(volumeMouthLodEdge(i,8,1,k=>coarse[k]),coarse[i===8?1:0]);

});
