import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createTerrain} from './terrain.js';
import {undergroundFrame,undergroundSeams,worldAddress,regionScreenPoint,portalTransfer} from './underground-topology.js';
import {withYaw} from './projection.js';
import {PASSAGE_UPPER,PASSAGE_LOWER} from './passage.js';
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
test('all 24 terrain regions have exactly coincident three-dimensional portal seams in every camera direction',()=>{
 for(const seed of [54,8237,10000]){
  const t=createTerrain(seed);let previous=Infinity;
  for(let n=1;n<=24;n++){
   const {upper,lower}=undergroundSeams(t,n);
   for(const seam of [upper,lower]){
    const a=worldAddress(t,seam.a.zone,seam.a.depth,seam.pointA),b=worldAddress(t,seam.b.zone,seam.b.depth,seam.pointB);assert.ok(dist(a,b)<1e-8);
    for(const yaw of [-30,60,150,240])withYaw(yaw,()=>{
      const first=regionScreenPoint(seam.a,seam.a,seam.pointA),second=regionScreenPoint(seam.a,seam.b,seam.pointB);
      assert.ok(Math.hypot(first.x-second.x,first.y-second.y)<1e-8);
    });
   }
   const z=worldAddress(t,'cave',n,lower.pointB).z;
   assert.ok(z<previous);previous=z;
  }
 }
});
test('handoff preserves lateral position and starts just inside the actual adjoining seam, rather than jumping 64 units into a region',()=>{
 const terrain=createTerrain(10000);
 for(let n=1;n<=24;n++)for(const [side,seam] of [[PASSAGE_UPPER,undergroundSeams(terrain,n).upper],[PASSAGE_LOWER,undergroundSeams(terrain,n).lower]]){
  for(const [a,b,pa,pb,sign] of [[seam.a,seam.b,seam.pointA,seam.pointB,-1],[seam.b,seam.a,seam.pointB,seam.pointA,1]]){
   const p={x:pa.x+9,y:pa.y+sign*4},r=portalTransfer(terrain,n,side,a.zone,p);
   assert.equal(r.zone,b.zone);assert.equal(r.depth,b.depth);assert.equal(r.position.x,pb.x+9);assert.equal(r.position.y,pb.y+sign*4);
   const from=worldAddress(terrain,a.zone,a.depth,p),to=worldAddress(terrain,b.zone,b.depth,r.position);
   assert.ok(Math.hypot(from.x-to.x,from.y-to.y)<1e-8);
   assert.ok(Math.abs(from.z-to.z)<10); // bounded local height mismatch, not a deep teleport
  }
 }
});
test('authoritative crossing uses the continuous physical position and exposes only static adjacent excavation data to the local viewer',async()=>{
 const {createMatch,addPlayer}=await import('./match.js'),{beginWalkPassage,finishWalkPassage,createCave}=await import('./cave.js'),{withTerrain}=await import('./terrain.js'),{readSnapshot}=await import('../protocol/index.js'),{projectMatch}=await import('../protocol/match-state.js');
 const m=createMatch(0,10000),p=addPlayer(m,'a'),q=addPlayer(m,'b'),seam=undergroundSeams(m.terrain,1).upper;
 Object.assign(p,{x:seam.pointA.x+8,y:seam.pointA.y-2});
 const before=worldAddress(m.terrain,'surface',0,p);assert.ok(beginWalkPassage(m,p,{depth:1,side:PASSAGE_UPPER}));
 const after=worldAddress(m.terrain,'passage',1,p);assert.ok(dist(before,after)<4);assert.equal(p.x,seam.pointB.x+8);
 const lower=undergroundSeams(m.terrain,1).lower;Object.assign(p,{x:lower.pointA.x+8,y:lower.pointA.y-4});
 const beforeCave=worldAddress(m.terrain,'passage',1,p);assert.ok(withTerrain(m.terrain,()=>finishWalkPassage(m,p)));
 const afterCave=worldAddress(m.terrain,'cave',1,p);assert.ok(dist(beforeCave,afterCave)<8);
 const deep=withTerrain(m.terrain,()=>createCave(2));m.caves.set(2,deep);const cell=deep.layout.digSites[0].ids[0];deep.layout.dug.add(cell);
 Object.assign(p,{zone:'passage',passageDepth:2});const snap=readSnapshot(projectMatch(m),'a');assert.ok(snap.caveNeighbors[2].excavated.includes(cell));assert.ok(snap.caveNeighbors[1]);assert.equal(snap.bag.ore,p.bag.ore);assert.equal(readSnapshot(projectMatch(m),'b').caveNeighbors[2],undefined);assert.equal(q.zone,'surface');
});
