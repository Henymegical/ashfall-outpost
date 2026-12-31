import test from 'node:test';
import assert from 'node:assert/strict';
import {volumeOreGeometry} from './volume-ore-geometry.js';
import {volumeOreReserveBucket} from './volume-ore-stream.js';
import {createPlanetVolume,vlength} from '../shared/simulation/planet-volume.js';
import {radialToVolumeGrid,physicalVolumeGridGround,canonicalVolumeCell} from '../shared/simulation/volume-grid.js';
import {createVolumeStarterDeposits} from '../shared/simulation/volume-surface.js';
test('each real exposed facet is deterministic, low relief and within its own address on all six faces',()=>{
 const world=createPlanetVolume(23);
 const points=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1],[1,.999,.98],[-1,-.999,.98]];
 for(const point of points){
  const cell=canonicalVolumeCell(point),p={...cell,w:32,h:32,kind:'deposit',material:'cuprite',reserve:48};
  const a=volumeOreGeometry(world,p),b=volumeOreGeometry(world,p);
  assert.deepEqual(a.vertices,b.vertices);assert.equal(a.material,'cuprite');assert.ok(a.vertices.length>=23*18&&a.vertices.length%18===0&&a.groundSamples<64);
  for(let i=0;i<a.vertices.length;i+=6){
   const q=Array.from(a.vertices.slice(i,i+3)),g=radialToVolumeGrid(q);assert.ok(g.x>=p.x-.01&&g.x<p.x+32+.01&&g.y>=p.y-.01&&g.y<p.y+32+.01);
   const ground=physicalVolumeGridGround(world,g.x,g.y,{accurate:true,faceHint:cell.face}),alt=vlength(q)-vlength(ground);
   assert.ok(alt>=-1.6&&alt<6.2,'actual ground contact '+alt);
   assert.ok(a.vertices.slice(i+3,i+6).every(v=>v>=0&&v<=1));
  }
 }
});
test('depletion shrinks exposed ore without changing address or reserve',()=>{
 const world=createPlanetVolume(7),p=createVolumeStarterDeposits(world)[0],copy={...p},a=volumeOreGeometry(world,p),b=volumeOreGeometry(world,{...p,reserve:1});
 assert.deepEqual(p,copy);assert.ok(b.vertices.length<a.vertices.length);assert.equal(volumeOreReserveBucket(41),48);assert.equal(volumeOreReserveBucket(8),8);assert.equal(volumeOreReserveBucket(9),16);
});
