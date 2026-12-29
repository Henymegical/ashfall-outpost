import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMatch, addPlayer, applyCommand, stepMatch } from './match.js';
import { CAVE_ENTRY } from './cave.js';
import { projectMatch } from '../protocol/match-state.js';
import { readSnapshot } from '../protocol/index.js';
import { project } from './projection.js';

test('two explorers share cave resources and bank signals while the surface keeps working', () => {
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
  for(const beacon of match.cave.beacons){
    Object.assign(first,beacon);
    assert.equal(applyCommand(match,first,{type:'cave-interact'}).error,null);
  }
  Object.assign(first,match.cave.layout.exit);
  assert.equal(applyCommand(match,first,{type:'cave-door'}).error,null);
  assert.equal(first.bag.metal,6);
  assert.equal(match.cave.sector,1);
  assert.equal(second.zone,'cave');
  Object.assign(second,match.cave.layout.exit);
  assert.equal(applyCommand(match,second,{type:'cave-door'}).error,null);
  assert.equal(match.cave.sector,2);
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
