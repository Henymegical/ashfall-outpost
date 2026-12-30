import {test} from 'node:test';
import assert from 'node:assert/strict';
import {surveyCave,TILE} from './cave-layout.js';
import {shaftSite,caveArrival,chooseCavePassage,crystalYield} from './cave-sector.js';
import {createMatch,addPlayer,applyCommand,stepMatch} from './match.js';
import {projectMatch} from '../protocol/match-state.js';
import {readSnapshot,parseCommand} from '../protocol/index.js';

test('three deterministic cave levels have connected passage routes on 64 seeds',()=>{
 for(let seed=0;seed<64;seed++)for(let sector=1;sector<=3;sector++){
  const l=surveyCave(sector,seed),s=shaftSite(l),start=caveArrival(l),q=[[Math.floor(start.x/TILE),Math.floor(start.y/TILE)]],seen=new Set();
  assert.ok(l.open(start.x,start.y,10));
  for(let i=0;i<q.length;i++){
   const [x,y]=q[i],k=x+','+y;if(seen.has(k)||!l.grid[y]?.[x]||['#','c'].includes(l.grid[y][x]))continue;
   seen.add(k);for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]])q.push([x+dx,y+dy]);
  }
  if(sector<3){assert.ok(s,`${seed}:${sector} no shaft`);assert.ok(seen.has([Math.floor(s.x/TILE),Math.floor(s.y/TILE)].join(',')),`${seed}:${sector} isolated shaft`);assert.equal(chooseCavePassage(l,s,{stage:'available'}),'locked');assert.equal(chooseCavePassage(l,s,{stage:'installed'}),'descend');}
  else assert.equal(s,null);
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
