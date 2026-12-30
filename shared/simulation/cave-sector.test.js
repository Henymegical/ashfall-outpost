import {test} from 'node:test';
import assert from 'node:assert/strict';
import {surveyCave,TILE} from './cave-layout.js';
import {shaftSite,caveArrival,chooseCavePassage,crystalYield} from './cave-sector.js';
import {createMatch,addPlayer,applyCommand,stepMatch} from './match.js';
import {projectMatch} from '../protocol/match-state.js';
import {readSnapshot,parseCommand} from '../protocol/index.js';

test('historic cave levels retain connected passage routes on 64 seeds',()=>{
 for(let seed=0;seed<64;seed++)for(let sector=1;sector<=3;sector++){
  const l=surveyCave(sector,seed),s=shaftSite(l),start=caveArrival(l),q=[[Math.floor(start.x/TILE),Math.floor(start.y/TILE)]],seen=new Set();
  assert.ok(l.open(start.x,start.y,10));
  for(let i=0;i<q.length;i++){
   const [x,y]=q[i],k=x+','+y;if(seen.has(k)||!l.grid[y]?.[x]||['#','c'].includes(l.grid[y][x]))continue;
   seen.add(k);for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]])q.push([x+dx,y+dy]);
  }
  if(sector<=3){assert.ok(s,`${seed}:${sector} no shaft`);assert.ok(seen.has([Math.floor(s.x/TILE),Math.floor(s.y/TILE)].join(',')),`${seed}:${sector} isolated shaft`);assert.equal(chooseCavePassage(l,s,{stage:'available'}),'locked');assert.equal(chooseCavePassage(l,s,{stage:'installed'}),'descend');}

  if(sector>1)assert.ok(new Set(l.rooms.map(r=>r.kind).filter(Boolean)).size>=3);
  assert.equal(chooseCavePassage(l,l.exit,{}),sector===1?'surface':'ascend');
 }
 assert.equal(crystalYield(1),2);assert.equal(crystalYield(3),4);
});
test('players on different cave levels share progress but not creatures, veins or old movement',()=>{
 const m=createMatch(0,8237),a=addPlayer(m,'a'),b=addPlayer(m,'b');
 Object.assign(a,m.terrain.entry);Object.assign(b,m.terrain.entry);
 const cmd=(p,type)=>applyCommand(m,p,{type}).error;
 assert.equal(cmd(a,'cave-door'),null);assert.equal(cmd(b,'cave-door'),null);
 const shaft=shaftSite(m.cave.layout);Object.assign(a,{x:shaft.x,y:shaft.y});
 assert.equal(m.expedition.stage,'open');assert.equal(cmd(a,'sample-claim'),'sample-unavailable');assert.equal(cmd(a,'cave-door'),null);
 assert.equal(a.caveSector,2);assert.equal(b.caveSector,1);const level=m.caves.get(2);
 const sa=readSnapshot(projectMatch(m),'a'),sb=readSnapshot(projectMatch(m),'b');
 assert.equal(sa.cave.sector,2);assert.equal(sb.cave.sector,1);assert.deepEqual(sa.cave.veins,level.veins);assert.deepEqual(sb.cave.veins,m.cave.veins);
 const bad=parseCommand({type:'move',x:1,y:0,seq:1,zone:'cave',epoch:0,caveSector:1});
 assert.equal(applyCommand(m,a,bad).error,'wrong-zone');const old={x:a.x,y:a.y};stepMatch(m);assert.deepEqual({x:a.x,y:a.y},old);
 const deeper=shaftSite(level.layout);Object.assign(a,{x:deeper.x,y:deeper.y});assert.equal(cmd(a,'cave-door'),null);assert.equal(a.caveSector,3);
 const third=m.caves.get(3);assert.notEqual(third.layout,level.layout);Object.assign(a,third.layout.exit);assert.equal(cmd(a,'cave-door'),null);assert.equal(a.caveSector,2);
 Object.assign(a,level.layout.exit);assert.equal(cmd(a,'cave-door'),null);assert.equal(a.caveSector,1);
 Object.assign(a,m.cave.layout.exit);assert.equal(cmd(a,'cave-door'),null);assert.equal(a.zone,'surface');assert.equal(b.zone,'cave');
});

test('deep stratified expedition has deterministic return points, genuine buried descents, and bounded sector commands',async()=>{
 const {MAX_CAVE_SECTOR,shaftDiscovered,caveStratum}=await import('./cave-sector.js');
 const {wallMineCandidate}=await import('./cave-excavation.js');
 let hidden=0;
 for(const seed of [0,54,8237,10000,99999])for(let n=4;n<=MAX_CAVE_SECTOR;n++){
  const l=surveyCave(n,seed),s=shaftSite(l);
  assert.ok(l.open(caveArrival(l).x,caveArrival(l).y,10),`${seed}:${n} entry`);
  if(n===MAX_CAVE_SECTOR){assert.equal(s,null);continue;}
  assert.ok(s,`${seed}:${n} missing shaft`);
  assert.deepEqual(s,shaftSite(surveyCave(n,seed)));
  if(s.gateId!==undefined){
   hidden++;assert.equal(shaftDiscovered(l,s),false);assert.equal(chooseCavePassage(l,s,{stage:'open'}),null);
   assert.equal(l.open(s.x,s.y,10),false);
   const p=[[1,0],[-1,0],[0,1],[0,-1]].map(([dx,dy])=>({x:s.x+dx*48,y:s.y+dy*48})).find(p=>wallMineCandidate(l,p,s.gateId));
   assert.ok(p,`${seed}:${n} gate has no reachable face`);
   l.dug.add(s.gateId);assert.equal(shaftDiscovered(l,s),true);assert.ok(l.open(s.x,s.y,10));
  }
  assert.equal(chooseCavePassage(l,s,{stage:'open'}),'descend');
  assert.deepEqual(caveArrival(l,true),{x:s.x,y:s.y});
 }
 assert.ok(hidden>=40,`Too few buried gates ${hidden}`);
 assert.ok(new Set(Array.from({length:MAX_CAVE_SECTOR},(_,i)=>caveStratum(i+1).name)).size>=8);
 assert.ok(parseCommand({type:'move',x:1,y:0,seq:1,zone:'cave',epoch:0,caveSector:MAX_CAVE_SECTOR}));
 assert.equal(parseCommand({type:'move',x:1,y:0,seq:1,zone:'cave',epoch:0,caveSector:MAX_CAVE_SECTOR+1}),null);
});

test('server mines actual hidden descent, enters fifth level and returns to opened gate without changing other floors',async()=>{
 const {stepCaveMining,startCaveMining}=await import('./cave.js');
 const {wallMineCandidate}=await import('./cave-excavation.js');
 const m=createMatch(0,10000),a=addPlayer(m,'a'),b=addPlayer(m,'b');
 Object.assign(a,m.terrain.entry);assert.equal(applyCommand(m,a,{type:'cave-door'}).error,null);
 for(let n=1;n<4;n++){
  const s=shaftSite(m.caves.get(n).layout);Object.assign(a,{x:s.x,y:s.y});
  assert.equal(applyCommand(m,a,{type:'cave-door'}).error,null);
 }
 const cave=m.caves.get(4),s=shaftSite(cave.layout);assert.ok(s.gateId!==undefined);
 const p=[[1,0],[-1,0],[0,1],[0,-1]].map(([dx,dy])=>({x:s.x+dx*48,y:s.y+dy*48})).find(p=>wallMineCandidate(cave.layout,p,s.gateId));assert.ok(p);
 Object.assign(a,p);assert.equal(applyCommand(m,a,{type:'cave-door'}).error,'out-of-range');
 assert.equal(startCaveMining(m,a,'wall:'+s.gateId),null);stepCaveMining(m,a,4000);
 assert.ok(cave.layout.dug.has(s.gateId));const mined=a.bag.stone;
 assert.equal(startCaveMining(m,a,'wall:'+s.gateId),'no-resource');assert.equal(a.bag.stone,mined);
 Object.assign(a,{x:s.x,y:s.y});assert.equal(applyCommand(m,a,{type:'cave-door'}).error,null);assert.equal(a.caveSector,5);
 assert.equal(readSnapshot(projectMatch(m),'a').cave.sector,5);assert.equal(readSnapshot(projectMatch(m),'b').cave.sector,1);
 Object.assign(a,m.caves.get(5).layout.exit);assert.equal(applyCommand(m,a,{type:'cave-door'}).error,null);assert.equal(a.caveSector,4);
 assert.ok(cave.layout.dug.has(s.gateId));assert.ok(cave.layout.open(a.x,a.y,10));
 assert.equal(m.caves.get(1).layout.dug.size,0);
});
