// Exact legacy mathematical references; CPU timings, not browser FPS.
import assert from 'node:assert/strict';import {createPlanetVolume,vsub,vdot,VOLUME_CHUNK} from '../shared/simulation/planet-volume.js';
import {volumeSurfaceProps} from '../shared/simulation/volume-surface.js';import {volumeUnitCenter} from '../shared/simulation/volume-grid.js';import {makePlanetCamera,planetTangentBasis,projectPlanetPoint} from '../shared/simulation/planet-camera.js';import {volumeTerrainMeshVisible,localVolumeChunkIds} from '../src/planet-volume-renderer.js';import {volumeLodSeam} from '../src/volume-lod-seam.js';
const clamp=v=>Math.max(0,Math.min(1,Number(v)||0));
function previousProject(camera,p){
 const d=vsub(p,camera.eye),z=vdot(d,camera.view);if(z<=camera.near||z>camera.far)return null;
 const blend=camera.perspective??1,s=camera.scale/(camera.distance*(1-blend)+z*blend);return {x:camera.width/2+vdot(d,camera.right)*s,y:camera.height/2-vdot(d,camera.up)*s,z,scale:s};
}
function previousMeshVisible(camera,center){
 const rel=vsub(center,camera.eye),z=vdot(rel,camera.view),r=VOLUME_CHUNK*.88,w=camera.distance*(1-(camera.perspective??1))+Math.max(camera.near,z+r)*(camera.perspective??1);
 return !(z+r<camera.near||z-r>camera.far||Math.abs(vdot(rel,camera.right))>camera.width*w/(2*camera.scale)+r||Math.abs(vdot(rel,camera.up))>camera.height*w/(2*camera.scale)+r);
}
function previousSeam(id,ready){
 const cell=id.split(':').map(Number),min=cell.map(v=>v*VOLUME_CHUNK),low=[],high=[];
 for(let i=0;i<3;i++){const a=[...cell],b=[...cell];a[i]--;b[i]++;low.push(1-clamp(ready(a.join(':'))));high.push(1-clamp(ready(b.join(':'))));}
 return {min,low,high};
}
const cases=[];for(const seed of [512,117167442,1313]){const w=createPlanetVolume(seed),p=w.mouth.approach,pts=volumeSurfaceProps(w,p,new Map(),2450).map(q=>volumeUnitCenter(w,q));const ids=localVolumeChunkIds(p,2).slice(0,56),centers=ids.map(id=>id.split(':').map(v=>(Number(v)+.5)*VOLUME_CHUNK));const frame=planetTangentBasis(p);
 for(let i=0;i<120;i++){const yaw=i*Math.PI/24,pitch=.087+1.397*(.5+.5*Math.sin(i*.27)),cam=makePlanetCamera(p,frame,{yaw,pitch,distance:580,perspective:.16,zoom:[.8,1.8,6][i%3],width:1920,height:1080});const ready=new Map(ids.map((id,j)=>[id,(i+j)%12/11]));cases.push({cam,pts,ids,centers,ready:k=>ready.get(k)});}}
let comparisons=0,meshCompares=0,seamCompares=0;
for(const {cam,pts,ids,centers,ready} of cases){for(const p of pts){assert.deepEqual(projectPlanetPoint(cam,p),previousProject(cam,p));comparisons++;}for(let i=0;i<ids.length;i++){assert.equal(volumeTerrainMeshVisible(cam,centers[i]),previousMeshVisible(cam,centers[i]));meshCompares++;assert.deepEqual(volumeLodSeam(ids[i],ready),previousSeam(ids[i],ready));seamCompares++;}}
const med=v=>v.sort((a,b)=>a-b)[Math.floor(v.length/2)];
for(const [kind,old,cur] of [['projection',previousProject,projectPlanetPoint],['mesh',previousMeshVisible,volumeTerrainMeshVisible],['seam',previousSeam,volumeLodSeam]]){const a=[],b=[];let checksum=0;for(let rep=0;rep<9;rep++)for(const [series,fn] of rep%2?[[b,cur],[a,old]]:[[a,old],[b,cur]]){const start=performance.now();for(const {cam,pts,ids,centers,ready} of cases){if(kind==='projection')for(const p of pts){const q=fn(cam,p);checksum+=q?.x??0;}else if(kind==='mesh')for(const p of centers)checksum+=fn(cam,p)?1:0;else for(const id of ids)checksum+=fn(id,ready).low[0];}series.push(performance.now()-start);}console.log(kind,JSON.stringify({oldMs:med(a),newMs:med(b),checksum}));}console.log({comparisons,meshCompares,seamCompares});
