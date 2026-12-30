import {test} from 'node:test';
import assert from 'node:assert/strict';
import {surveyCave,centerOf} from './cave-layout.js';
import {shaftSite,caveArrival} from './cave-sector.js';
import {caveOreAt} from './ore-geology.js';
import {annexProfile,annexDiscovered,annexVisible} from './cave-annexes.js';
import {caveCreatureSpawns} from './cave-creatures.js';
import {caveRoute,caveNavigationPlan} from './cave-nav.js';
import {wallMineCandidate,rewardExcavation,excavationOpen} from './cave-excavation.js';

test('672 deep worlds have sealed natural envelope chambers without altering existing geometry, spawns, shafts or mineral IDs',()=>{
 let annexCount=0;
 for(let seed=0;seed<32;seed++)for(let n=4;n<=24;n++){
  const before=surveyCave(n,seed,{annexes:false}),after=surveyCave(n,seed),cols=before.grid[0].length;
  assert.ok(after.annexes.length>=1&&after.annexes.length<3,`${seed}/${n}`);
  assert.equal(after.grid.length,before.grid.length);assert.equal(after.grid[0].length,cols);
  assert.deepEqual(after.rooms,before.rooms);assert.deepEqual(after.digSites,before.digSites);assert.deepEqual(after.pockets,before.pockets);
  assert.deepEqual(shaftSite(after),shaftSite(before),`shaft changed ${seed}/${n}`);
  assert.deepEqual(caveCreatureSpawns(after).filter(s=>s.id<200),caveCreatureSpawns(before),`native spawn changed ${seed}/${n}`);
  for(let y=0;y<before.grid.length;y++)for(let x=0;x<cols;x++)if(before.grid[y][x]!=='#')assert.equal(after.grid[y][x],before.grid[y][x]);
  for(const a of after.annexes){
   annexCount++;assert.ok(a.chamber.length>=13);assert.ok(a.mineralIds.length>=4);
   assert.equal(after.grid[Math.floor(a.gateId/cols)][a.gateId%cols],'d');assert.ok(!after.open(a.gate.x,a.gate.y));assert.ok(after.open(a.center.x,a.center.y));
   assert.ok(wallMineCandidate(after,{x:a.gate.x+(a.anchor.x-a.gate.x)*.75,y:a.gate.y+(a.anchor.y-a.gate.y)*.75},a.gateId));
   for(const id of a.mineralIds){const ore=caveOreAt(after,id);assert.equal(ore.key,annexProfile(a.kind).family);assert.ok(ore.grade>=3);assert.equal(after.grid[Math.floor(id/cols)][id%cols],'d');}
  }
 }
 assert.ok(annexCount>=1100);
});
test('sealed annex becomes physically reachable only after mining its gate and saves deterministically',()=>{
 const l=surveyCave(4,10000),a=l.annexes[0],player={x:a.gate.x+(a.anchor.x-a.gate.x)*.75,y:a.gate.y+(a.anchor.y-a.gate.y)*.75,bag:{}};
 assert.ok(!caveRoute(l,[],player,a.center));
 const vein=wallMineCandidate(l,player,a.gateId);assert.ok(vein);l.dug.add(a.gateId);rewardExcavation(player.bag,l.sector,vein.id,l);
 const route=caveRoute(l,[],player,a.center);assert.ok(route&&!route.blocked);assert.equal(player.bag[annexProfile(a.kind).family],1);
 const restored=surveyCave(4,10000);excavationOpen(restored,l.dug);assert.ok(restored.open(a.gate.x,a.gate.y));assert.ok(caveRoute(restored,[],player,a.center));assert.equal(wallMineCandidate(restored,player,a.gateId),null);
});

test('visibility follows a real alternate cut into an annex, not a nearby cut on the far side of the solid labelled gate',()=>{
 const l=surveyCave(4,10000),a=l.annexes[0],cols=l.grid[0].length;
 assert.equal(annexDiscovered(l,a),false);assert.equal(annexVisible(l,a.center),false);
 const mineral=a.mineralIds.find(id=>a.chamber.some(c=>Math.abs(id%cols-c%cols)+Math.abs(Math.floor(id/cols)-Math.floor(c/cols))===1));
 assert.ok(mineral);l.dug.add(mineral);assert.equal(annexDiscovered(l,a),true);assert.equal(annexVisible(l,a.center),true);assert.equal(l.dug.has(a.gateId),false);
});
