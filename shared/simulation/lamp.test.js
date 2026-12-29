import test from 'node:test';
import assert from 'node:assert/strict';
import {createMatch,addPlayer,applyCommand} from './match.js';
import {createStock,unit,supply,slots} from './factory.js';
import {craft} from './inventory.js';
import {canUpgradeScanner} from './actions.js';
import {projectMatch} from '../protocol/match-state.js';
import {readSnapshot,parseCommand} from '../protocol/index.js';

test('autonomous crystal lamp can be crafted without coal or grid power',()=>{
  const stock=createStock(),bag={metal:2,crystal:1,ore:0};
  assert.equal(stock.lamp,2);assert.equal(slots.indexOf('lamp'),7);
  assert.equal(craft('lamp',1,bag,stock),1);assert.equal(stock.lamp,3);
  assert.equal(bag.metal,0);assert.equal(bag.crystal,0);
  const lamp=unit('lamp',0,0);
  assert.equal(lamp.w,32);assert.equal(lamp.h,32);assert.equal(supply([lamp]),false);
  assert.equal(lamp.powered,true);lamp.enabled=false;supply([lamp]);assert.equal(lamp.powered,false);
});
test('lamp build, toggle, snapshot and demolition work in authoritative match',()=>{
  const match=createMatch(0,8237),player=addPlayer(match,'first');
  assert.equal(applyCommand(match,player,parseCommand({type:'build',kind:'lamp',x:1184,y:1024,dir:0,portLane:0,id:1})).error,null);
  assert.equal(player.stock.lamp,1);
  const [id,lamp]=[...match.unitsById].find(([,p])=>p.kind==='lamp');
  assert.ok(lamp.powered);
  assert.equal(readSnapshot(projectMatch(match),'first').units[id].powered,true);
  assert.equal(applyCommand(match,player,{type:'power',unitId:id}).error,null);
  assert.equal(lamp.powered,false);
  assert.equal(applyCommand(match,player,{type:'power',unitId:id}).error,null);
  assert.equal(lamp.powered,true);
  assert.equal(applyCommand(match,player,{type:'demolish',unitId:id}).error,null);
  assert.equal(player.stock.lamp,2);
  assert.equal(match.units.some(p=>p.kind==='lamp'),false);
});
test('scanner interaction follows the actual core rather than the removed beacon',()=>{
  const core=unit('relay',480,480);
  assert.equal(canUpgradeScanner({x:460,y:520},[core]),true);
  assert.equal(canUpgradeScanner({x:1090,y:985},[core]),false);
  assert.equal(canUpgradeScanner({x:460,y:520},[]),false);
});
