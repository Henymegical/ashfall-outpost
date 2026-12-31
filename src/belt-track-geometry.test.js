import test from 'node:test';
import assert from 'node:assert/strict';
import {beltTrackPoint} from './belt-track-geometry.js';
const dirs=[[1,0],[0,1],[-1,0],[0,-1]];
test('straight and elbow belt geometry joins the incoming and outgoing world tile edges exactly',()=>{
 for(let dir=0;dir<4;dir++)for(const input of [dir,(dir+1)%4,(dir+3)%4]){
  const a=beltTrackPoint(dir,input,0,0,8),b=beltTrackPoint(dir,input,1,0,8);
  assert.ok(Math.hypot(a[0]+16*dirs[input][0],a[1]+16*dirs[input][1])<1e-8);
  assert.ok(Math.hypot(b[0]-16*dirs[dir][0],b[1]-16*dirs[dir][1])<1e-8);
  let length=0,last=a;for(let i=1;i<=100;i++){const p=beltTrackPoint(dir,input,i/100,0,8);const step=Math.hypot(p[0]-last[0],p[1]-last[1]);assert.ok(step>0&&step<.6);length+=step;last=p;}
  assert.ok(length>20&&length<33);assert.equal(a[2],8);assert.equal(b[2],8);
 }
});
test('animated 3D slat buffer moves along exactly the same conveyor path',async()=>{
 const {fillBeltSlatVertices,BELT_SLAT_VERTEX_FLOATS}=await import('./belt-track-geometry.js');
 for(const [d,i] of [[0,0],[1,0],[3,0]]){const a=fillBeltSlatVertices(d,i,0),b=fillBeltSlatVertices(d,i,.1);assert.equal(a.length,BELT_SLAT_VERTEX_FLOATS);assert.ok(a.every(Number.isFinite)&&b.every(Number.isFinite));assert.notDeepEqual(a,b);assert.deepEqual([...b.slice(0,3)],[...Float32Array.from(beltTrackPoint(d,i,.1,-8.5,5))]);}
});
