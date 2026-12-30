import {test} from 'node:test';
import assert from 'node:assert/strict';
import {surveyCave,centerOf} from './cave-layout.js';
import {excavationDuration,excavationReward,excavationOpen} from './cave-excavation.js';
import {createMatch,addPlayer,applyCommand,stepMatch} from './match.js';
import {caveCanStand,stepCaveMining} from './cave.js';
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

import {isExcavatable,wallMineCandidate,nearbyWallTargets,caveMineTarget} from './cave-excavation.js';
test('ordinary unmarked rock can be mined forward, sideways and backwards; protected rim and through-wall requests are rejected',()=>{
 const m=createMatch(0,8237),c=m.cave,p=addPlayer(m,'free'),cols=c.layout.grid[0].length;
 p.zone='cave';p.caveSector=1;c.enemies=[];c.vents=[];
 const target=(()=>{
  for(let y=3;y<c.layout.grid.length-3;y++)for(let x=3;x<cols-3;x++){
   if(c.layout.grid[y][x]!=='.')continue;
   for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
    const first=(y+dy)*cols+x+dx,second=(y+dy*2)*cols+x+dx*2,lateral=(y+dy+dx)*cols+x+dx-dy;
    if([first,second,lateral].every(id=>c.layout.grid[Math.floor(id/cols)][id%cols]==='#'&&isExcavatable(c.layout,id)))return {x,y,dx,dy,first,second,lateral};
   }
  }
 })();assert.ok(target);
 const {x,y,dx,dy,first,second,lateral}=target;
 Object.assign(p,centerOf(x,y));assert.ok(wallMineCandidate(c.layout,p,first));assert.equal(wallMineCandidate(c.layout,p,second),null);
 assert.equal(applyCommand(m,p,{type:'mine',targetId:'wall:'+second}).error,'no-resource');assert.equal(applyCommand(m,p,{type:'mine',targetId:'wall:0'}).error,'no-resource');
 const mine=id=>{assert.equal(applyCommand(m,p,{type:'mine',targetId:'wall:'+id}).error,null);for(let i=0;i<excavationDuration/50;i++)stepMatch(m);assert.ok(c.layout.dug.has(id));};
 mine(first);Object.assign(p,centerOf(first%cols,Math.floor(first/cols)));assert.ok(wallMineCandidate(c.layout,p,second));assert.ok(wallMineCandidate(c.layout,p,lateral));
 mine(lateral);mine(second);
 const state=readSnapshot(projectMatch(m),'free');assert.ok([first,second,lateral].every(id=>state.cave.excavated.includes(id)));
 const copy=surveyCave(1,8237);excavationOpen(copy,state.cave.excavated);assert.ok([first,second,lateral].every(id=>{const v=centerOf(id%cols,Math.floor(id/cols));return copy.open(v.x,v.y)}));
 // Replaying the same tile cannot grant another resource.
 assert.equal(applyCommand(m,p,{type:'mine',targetId:'wall:'+first}).error,'no-resource');
});
test('every exposed ordinary interior face can be mined from its adjacent floor, including narrow corners and boundary-adjacent walls',()=>{
 let faces=0;
 for(const seed of [54,8237,...Array.from({length:24},(_,i)=>i)])for(const sector of [1,2,3]){
  const l=surveyCave(sector,seed),cols=l.grid[0].length;
  for(let y=1;y<l.grid.length-1;y++)for(let x=1;x<cols-1;x++){
   const id=y*cols+x;if(!isExcavatable(l,id))continue;
   for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
    const from=centerOf(x+dx,y+dy);
    if(!l.open(from.x,from.y,8))continue;
    assert.ok(wallMineCandidate(l,from,id),['face',seed,sector,id,dx,dy].join('/'));
    // Off-centre approach along the same face is valid whenever the player
    // remains within the adjacent floor cell.
    const corner={x:from.x-dy*19-dx*12,y:from.y+dx*19-dy*12};
    if(l.open(corner.x,corner.y,8))assert.ok(wallMineCandidate(l,corner,id),'oblique face');
    faces++;
   }
  }
 }
 assert.ok(faces>10000,faces);
});

import {caveMiningAim} from './cave-excavation.js';
import {withYaw} from './projection.js';
test('cursor selects the actual exposed workface in all four camera orientations rather than its hidden centre',()=>{
 const base=surveyCave(1,54),grid=Array.from({length:7},(_,y)=>Array.from({length:7},(_,x)=>x===0||y===0||x===6||y===6?'#':'.'));grid[3][3]='#';
 const l={...base,grid,exit:centerOf(1,5),dug:new Set(),open(x,y){const a=Math.floor(x/64),b=Math.floor(y/64);return grid[b]?.[a]==='.';}},id=3*7+3;
 for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]])for(const yaw of [0,90,180,270]){
  const pos=centerOf(3+dx,3+dy),target=wallMineCandidate(l,pos,id);assert.ok(target);
  withYaw(yaw,()=>{const screen=l.relief.project(target.x+dx*29,target.y+dy*29,23);assert.equal(caveMiningAim(l,[],pos,screen),'wall:'+id);});
 }
});
test('a saved shaft approaching the old boundary in world 10000 can continue into the new rock envelope',()=>{
 const m=createMatch(0,10000),c=m.cave,p=addPlayer(m,'boundary'),l=c.layout,cols=l.grid[0].length,pad=l.padding;
 // Find an open cell with a straight rock strip to the former left edge.
 let lane;
 for(let y=pad+1;y<pad+27&&!lane;y++)for(let x=pad+2;x<pad+12&&!lane;x++){
  if(l.grid[y][x]!=='.')continue;
  if(Array.from({length:x-pad},(_,i)=>l.grid[y][pad+i]).every(cell=>cell==='#'||cell==='d'))lane={x,y};
 }
 assert.ok(lane);const {x,y}=lane;
 // Model already excavated cells from an old save up to its protected x=0 rim.
 for(let i=pad+1;i<x;i++)l.dug.add(y*cols+i);
 Object.assign(p,centerOf(pad+1,y),{zone:'cave',caveSector:1});c.enemies=[];c.vents=[];
 const oldRim=y*cols+pad;assert.ok(wallMineCandidate(l,p,oldRim));
 const dig=id=>{assert.equal(applyCommand(m,p,{type:'mine',targetId:'wall:'+id}).error,null);for(let n=0;n<excavationDuration/50;n++)stepMatch(m);assert.ok(l.dug.has(id));};
 dig(oldRim);Object.assign(p,centerOf(pad,y));const beyond=y*cols+pad-1;assert.ok(wallMineCandidate(l,p,beyond));dig(beyond);assert.ok(l.open((pad-.5)*64,(y+.5)*64));
});
test('a miner can shift along the selected workface but leaving tool range cancels excavation',()=>{
 const m=createMatch(0,10000),p=addPlayer(m,'sliding'),c=m.cave,l=c.layout,cols=l.grid[0].length;
 const site=l.digSites[0],id=site.ids[0],wall=centerOf(id%cols,Math.floor(id/cols)),from=centerOf(site.x,site.y);
 Object.assign(p,from,{zone:'cave',caveSector:1});c.enemies=[];c.vents=[];
 assert.equal(applyCommand(m,p,{type:'mine',targetId:'wall:'+id}).error,null);p.moving=true;
 const dx=(wall.x-from.x)/64,dy=(wall.y-from.y)/64;p.x-=dy*8;p.y+=dx*8;
 stepCaveMining(m,p,50);assert.ok(p.mining?.elapsed>0);
 Object.assign(p,{x:from.x-dx*100,y:from.y-dy*100});p.moving=true;stepCaveMining(m,p,50);assert.equal(p.mining,null);assert.ok(!l.dug.has(id));
});
