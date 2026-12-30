import {test} from 'node:test';
import assert from 'node:assert/strict';
import {surveyCave,centerOf} from './cave-layout.js';
import {excavationDuration,excavationReward,excavationOpen} from './cave-excavation.js';
import {createMatch,addPlayer,applyCommand,stepMatch} from './match.js';
import {caveCanStand} from './cave.js';
import {readSnapshot} from '../protocol/index.js';
import {projectMatch} from '../protocol/match-state.js';
test('every floor has deterministic solid deposits opening one tile at a time; original cave routes remain open',()=>{
 for(const seed of [null,54,8237,...Array.from({length:64},(_,i)=>i)])for(const sector of [1,2,3]){
  const l=surveyCave(sector,seed),cols=l.grid[0].length;
  assert.ok(l.digSites.length>=3,seed+'/'+sector);
  assert.deepEqual(l.digSites,surveyCave(sector,seed).digSites);
  assert.ok(l.digSites.some(s=>Math.hypot(s.x-l.rooms[0].x,s.y-l.rooms[0].y)<9));
  for(const s of l.digSites){
   assert.ok(s.ids.length>=2);
   const from=centerOf(s.x,s.y);assert.ok(l.open(from.x,from.y));
   for(const id of s.ids){const p=centerOf(id%cols,Math.floor(id/cols));assert.equal(l.open(p.x,p.y),false);l.dug.add(id);assert.ok(l.open(p.x,p.y));}
  }
 }
});
test('authoritative digging rewards actual stone only once and unblocks both movement and projectile geometry',()=>{
 const m=createMatch(0,54),a=addPlayer(m,'a'),b=addPlayer(m,'b'),c=m.cave;
 Object.assign(a,{zone:'cave',caveSector:1});Object.assign(b,{zone:'cave',caveSector:1});
 c.enemies=[];c.vents=[];
 const site=c.layout.digSites[0],id=site.ids[0],v=c.veins.find(v=>v.id===id),from=centerOf(site.x,site.y),dx=(v.x-from.x)/64,dy=(v.y-from.y)/64;
 Object.assign(a,{x:v.x-dx*48,y:v.y-dy*48});Object.assign(b,{x:a.x,y:a.y});
 assert.ok(caveCanStand(c.layout,c.veins,a.x,a.y));assert.equal(caveCanStand(c.layout,c.veins,v.x,v.y),false);
 const old=a.bag.stone,oldB=b.bag.stone;
 assert.equal(applyCommand(m,a,{type:'mine'}).error,null);assert.equal(a.mining.target.id,id);
 assert.equal(applyCommand(m,b,{type:'mine'}).error,null);
 for(let i=0;i<excavationDuration/50;i++)stepMatch(m);
 assert.equal(a.bag.stone,old+excavationReward(1,id).stone);assert.equal(b.bag.stone,oldB);
 assert.ok(c.layout.open(v.x,v.y));assert.ok(caveCanStand(c.layout,c.veins,v.x,v.y));
 const snapshot=readSnapshot(projectMatch(m),'b');assert.ok(!snapshot.cave.veins.some(v=>v.id===id));assert.ok(snapshot.cave.veins.some(v=>v.id===site.ids[1]&&v.excavation));
 const again=surveyCave(1,54);excavationOpen(again,[id]);assert.ok(again.open(v.x,v.y));
 const next=c.veins.find(v=>v.id===site.ids[1]);assert.equal(again.open(next.x,next.y),false);
 Object.assign(a,{x:next.x-dx*48,y:next.y-dy*48});assert.ok(caveCanStand(c.layout,c.veins,a.x,a.y));assert.equal(applyCommand(m,a,{type:'mine'}).error,null);assert.equal(a.mining.target.id,next.id);
});
