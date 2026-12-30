import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMatch, addPlayer, applyCommand, stepMatch } from './match.js';
import { CAVE_ENTRY,caveCanStand,stepCaveCreature,createCaveCreature,canEnterSurfaceCave,caveMouthDistance } from './cave.js';
import { projectMatch } from '../protocol/match-state.js';
import { readSnapshot } from '../protocol/index.js';
import { project } from './projection.js';

test('two explorers share cave resources and return without signal rewards', () => {
  const match=createMatch();
  const first=addPlayer(match,'first'), second=addPlayer(match,'second');
  Object.assign(first,CAVE_ENTRY);
  Object.assign(second,CAVE_ENTRY);
  assert.equal(applyCommand(match,first,{type:'cave-door'}).error,null);
  assert.equal(applyCommand(match,second,{type:'cave-door'}).error,null);
  const target=match.cave.veins[0];
  Object.assign(first,target);
  Object.assign(second,target);
  assert.equal(applyCommand(match,first,{type:'mine'}).error,null);
  assert.equal(applyCommand(match,second,{type:'mine'}).error,null);
  for(let i=0;i<22;i++)stepMatch(match);
  assert.equal(first.bag.crystal+second.bag.crystal,2);
  assert.equal(match.cave.veins.some(vein=>vein.id===target.id),false);
  assert.equal(readSnapshot(projectMatch(match),'second').cave.veins.some(vein=>vein.id===target.id),false);
  assert.equal('beacons' in match.cave,false);
  assert.equal('signals' in match.cave,false);
  const initialMetal=first.bag.metal;
  Object.assign(first,match.cave.layout.exit);
  assert.equal(applyCommand(match,first,{type:'cave-door'}).error,null);
  assert.equal(first.bag.metal,initialMetal);
  assert.equal(match.cave.sector,1);
  assert.equal(second.zone,'cave');
  Object.assign(second,match.cave.layout.exit);
  assert.equal(applyCommand(match,second,{type:'cave-door'}).error,null);
  assert.equal(match.cave.sector,1);
});

test('cave combat and hazards use shared server state', () => {
  const match=createMatch();
  const first=addPlayer(match,'first'), second=addPlayer(match,'second');
  Object.assign(first,CAVE_ENTRY);
  Object.assign(second,CAVE_ENTRY);
  applyCommand(match,first,{type:'cave-door'});
  applyCommand(match,second,{type:'cave-door'});
  const enemy=match.cave.enemies[0];
  const origin={x:enemy.x+32,y:enemy.y};
  assert.ok(match.cave.layout.open(origin.x,origin.y));
  Object.assign(first,origin);
  enemy.hp=1;
  const aim=project(enemy.x,enemy.y);
  aim.y-=9;
  assert.equal(applyCommand(match,first,{type:'fire',...aim}).error,null);
  assert.equal(match.cave.enemies.includes(enemy),false);
  assert.equal(readSnapshot(projectMatch(match),'second').cave.enemies.some(e=>e.id===enemy.id),false);
  const vent=match.cave.vents[0];
  Object.assign(second,vent);
  match.time=(Math.ceil(vent.offset/4500)*4500-vent.offset)+3300;
  stepMatch(match);
  assert.equal(second.health,88);
});

test('scanner upgrades spend the acting player’s resources at the camp', () => {
  const match=createMatch();
  const first=addPlayer(match,'first'),second=addPlayer(match,'second');
  Object.assign(first,{x:1090,y:985});
  first.bag.crystal=4;
  first.bag.metal=2;
  assert.equal(applyCommand(match,first,{type:'scanner'}).error,null);
  assert.equal(match.scanner,1);
  assert.equal(first.bag.crystal,0);
  assert.equal(second.bag.crystal,0);
  assert.equal(readSnapshot(projectMatch(match),'second').cave.scanner,1);
});

test('live crystals block movement but mined crystals release the same footprint',()=>{
  const match=createMatch(),player=addPlayer(match,'miner');
  Object.assign(player,CAVE_ENTRY);applyCommand(match,player,{type:'cave-door'});
  const vein=match.cave.veins[0],layout=match.cave.layout;
  assert.ok(layout.open(vein.x,vein.y));
  assert.equal(caveCanStand(layout,match.cave.veins,vein.x,vein.y),false);
  assert.equal(caveCanStand(layout,[{center:vein}],vein.x,vein.y),false);
  const approach=[{x:vein.x+38,y:vein.y},{x:vein.x-38,y:vein.y},{x:vein.x,y:vein.y+38},{x:vein.x,y:vein.y-38}].find(p=>caveCanStand(layout,match.cave.veins,p.x,p.y));
  assert.ok(approach);Object.assign(player,approach);
  const before=player.bag.crystal;
  assert.equal(applyCommand(match,player,{type:'mine'}).error,null);
  for(let i=0;i<23;i++)stepMatch(match);
  assert.equal(player.bag.crystal,before+2);
  assert.equal(caveCanStand(layout,match.cave.veins,vein.x,vein.y),true);
});
test('authoritative movement stops at the crystal and crosses after mining',()=>{
  const match=createMatch(),player=addPlayer(match,'walker');
  Object.assign(player,CAVE_ENTRY);applyCommand(match,player,{type:'cave-door'});
  match.cave.enemies=[];match.cave.vents=[];
  const vein=match.cave.veins[0],layout=match.cave.layout;
  const dir=[1,-1].find(sign=>caveCanStand(layout,match.cave.veins,vein.x-sign*45,vein.y)&&layout.open(vein.x+sign*45,vein.y));
  assert.ok(dir);
  Object.assign(player,{x:vein.x-dir*45,y:vein.y});
  // Screen input now follows the relief; send the screen projection of the
  // intended world ray at each step to keep this a direct collision test.
  const walk=steps=>{for(let i=0;i<steps;i++){
    const a=layout.relief.project(player.x,player.y),b=layout.relief.project(player.x+dir,player.y);
    const dx=b.x-a.x,dy=b.y-a.y,n=Math.hypot(dx,dy);
    applyCommand(match,player,{type:'move',x:dx/n,y:dy/n});stepMatch(match);
  }};
  walk(20);
  assert.ok((vein.x-player.x)*dir>=25.9);
  assert.ok((vein.x-player.x)*dir<45);
  applyCommand(match,player,{type:'move',x:0,y:0});
  stepMatch(match);
  assert.equal(applyCommand(match,player,{type:'mine'}).error,null);
  for(let i=0;i<25;i++)stepMatch(match);
  assert.equal(match.cave.veins.some(v=>v.id===vein.id),false);
  walk(8);
  assert.ok((player.x-vein.x)*dir>8);
});
test('all cave creatures patrol independently with pauses and legal positions',()=>{
  const match=createMatch(),{layout,veins,enemies}=match.cave;
  for(const enemy of enemies){
    const from={x:enemy.x,y:enemy.y};let travel=0,stops=0,max=0;
    for(let time=50;time<=20000;time+=50){
      const event=stepCaveCreature(layout,veins,enemy,null,time,50);
      assert.equal(event.spore,null);
      const d=Math.hypot(enemy.x-from.x,enemy.y-from.y);
      max=Math.max(max,d);travel+=d;if(d<.001)stops++;
      Object.assign(from,{x:enemy.x,y:enemy.y});
      assert.ok(caveCanStand(layout,veins,enemy.x,enemy.y,10));
    }
    assert.ok(travel>140,'creature '+enemy.id+' patrol distance '+travel);
    assert.ok(stops>5&&max<=2.41);
  }
});
test('attack windups hold position and ranged creatures release one identifiable spore',()=>{
  const open={open:()=>true};
  const ranged=createCaveCreature({x:10,y:10},3),target={x:110,y:10};
  assert.equal(stepCaveCreature(open,[],ranged,target,100,50).spore,null);
  assert.equal(ranged.windup,950);
  stepCaveCreature(open,[],ranged,target,500,50);
  assert.equal(ranged.x,10);
  const event=stepCaveCreature(open,[],ranged,target,950,50);
  assert.equal(event.spore.id,'3:950');
  assert.equal(stepCaveCreature(open,[],ranged,target,1000,50).spore,null);
  const runner=createCaveCreature({x:10,y:10},2);
  stepCaveCreature(open,[],runner,target,100,50);
  stepCaveCreature(open,[],runner,target,500,50);
  assert.equal(runner.x,10);
  stepCaveCreature(open,[],runner,target,650,50);
  assert.ok(runner.x>25);
  stepCaveCreature(open,[],runner,target,900,50);
  assert.equal(runner.charge,0);
});

test('dash recovery preserves trajectory and locomotion while blocking another attack',()=>{
  const layout={open:()=>true},e=createCaveCreature({x:0,y:0},2),target={x:100,y:0};
  stepCaveCreature(layout,[],e,target,0,50);
  for(let t=50;t<800;t+=50)stepCaveCreature(layout,[],e,target,t,50);
  const x=e.x;
  const event=stepCaveCreature(layout,[],e,target,800,50);
  assert.equal(e.charge,0);
  assert.ok(e.x>x);
  assert.equal(event.hit,false);
  const later=e.x;
  stepCaveCreature(layout,[],e,target,850,50);
  assert.ok(e.x>later);
  assert.equal(e.charge,0);
  const before={x:e.x,y:e.y};
  stepCaveCreature(layout,[],e,{x:e.x+170,y:e.y},1050,50);
  assert.ok(e.x>before.x);
  assert.equal(e.charge,0);
});


test('cave entrance can be reached from every side, with identical range in all seeded worlds',async()=>{
  const {createTerrain,withTerrain}=await import('./terrain.js');
  const {canStand,createProps,RADIUS}=await import('./world.js');
  for(const seed of Array.from({length:64},(_,i)=>i).concat(123,8237,null)){
    const terrain=createTerrain(seed),mouth=terrain.mouth,cx=mouth.x+mouth.w/2,cy=mouth.y+mouth.h/2;
    const props=withTerrain(terrain,()=>[...createProps(),mouth]);
    for(const [dx,dy] of [[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1],[1,-1]]){
      const p={x:cx+dx*(mouth.w/2+RADIUS+4),y:cy+dy*(mouth.h/2+RADIUS+4)};
      assert.ok(canStand(p.x,p.y,props),`blocked approach seed ${seed}: ${dx},${dy}`);
      assert.ok(canEnterSurfaceCave(p,mouth));assert.ok(caveMouthDistance(p,mouth)<48);
    }
    assert.ok(!canEnterSurfaceCave({x:cx,y:cy-mouth.h/2-49},mouth));
  }
  const match=createMatch(0,123),p=addPlayer(match,'approach');const mouth=match.terrain.mouth,cx=mouth.x+mouth.w/2,cy=mouth.y+mouth.h/2;
  for(const [dx,dy] of [[1,0],[0,1],[-1,0],[0,-1]]){
    Object.assign(p,{x:cx+dx*(mouth.w/2+15),y:cy+dy*(mouth.h/2+15),zone:'surface'});
    assert.equal(applyCommand(match,p,{type:'cave-door'}).error,null);assert.equal(p.zone,'cave');
    Object.assign(p,match.cave.layout.exit);assert.equal(applyCommand(match,p,{type:'cave-door'}).error,null);
  }
});

test('ranged spore locks target elevation at windup and does not chase terrain or moving target',()=>{
 const layout={open:()=>true,relief:{height:x=>x===100?20:x===0?0:50}};
 const e=createCaveCreature({x:0,y:0},3);
 stepCaveCreature(layout,[],e,{x:100,y:0},100,50);
 const shot=stepCaveCreature(layout,[],e,{x:0,y:100},950,50).spore;
 assert.equal(shot.originX,0);assert.equal(shot.originY,0);assert.equal(shot.originZ,10);
 assert.equal(shot.slope,.2);assert.equal(shot.dx,1);assert.equal(shot.dy,0);
});
