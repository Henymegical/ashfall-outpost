import {test} from 'node:test';
import assert from 'node:assert/strict';
import {unit,supply,tick} from './factory.js';
import {depositResource,withdrawResource,craft} from './inventory.js';
import {healAtStation,assembleRocketModule,MED_READY,SYNTH_TIME} from './base-services.js';
import {createMatch,addPlayer,applyCommand,stepMatch} from './match.js';

test('synthesis consumes precise ingredients, pauses without power, then moves real alloy through belt to crate',()=>{
 const s=unit('synth',0,0,0),b=unit('belt',64,0,0),c=unit('crate',96,0),units=[s,b,c];
 const bag={metal:6,crystal:3,alloy:0};assert.equal(depositResource(s,bag,'metal',4),4);assert.equal(depositResource(s,bag,'crystal',2),2);
 supply(units,true);tick(units,SYNTH_TIME-50);assert.equal(s.alloy,0);supply(units,false);tick(units,8000);assert.equal(s.elapsed,SYNTH_TIME-50);
 supply(units,true);tick(units,50);assert.equal(s.metal,2);assert.equal(s.crystal,1);assert.equal(b.alloy,1);
 tick(units,900);assert.equal(c.alloy,1);assert.equal(withdrawResource(c,bag,'alloy'),1);assert.equal(bag.alloy,1);
 tick(units,SYNTH_TIME-900);assert.equal(s.metal,0);assert.equal(s.crystal,0);assert.equal(b.alloy,1);
 tick(units,900);assert.equal(c.alloy,1);assert.equal(s.alloy,0);
});
test('medbay charges on power, heals at cost of one fiber and is never usable from cave or afar',()=>{
 const s=unit('medbay',0,0),bag={fiber:2},a={x:32,y:80,zone:'surface',health:55};
 depositResource(s,bag,'fiber',2);supply([s],true);tick([s],MED_READY-1);
 assert.equal(healAtStation(s,a).error,'not-ready');tick([s],1);
 assert.equal(healAtStation(s,{...a,zone:'cave'}).error,'out-of-range');assert.equal(healAtStation(s,{...a,x:400}).error,'out-of-range');
 assert.deepEqual(healAtStation(s,a),{error:null,moved:40});assert.equal(a.health,95);assert.equal(s.fiber,1);
 assert.equal(healAtStation(s,a).error,'not-ready');tick([s],MED_READY);assert.equal(healAtStation(s,a).moved,5);assert.equal(s.fiber,0);
 assert.equal(healAtStation(s,a).error,'full');
});
test('three assembly modules require installed analyzer, exact materials and cannot duplicate',()=>{
 const bag={metal:8,alloy:6,crystal:4};assert.equal(assembleRocketModule(0,{stage:'delivered'},bag).error,'analyzer-required');
 for(let stage=0;stage<3;stage++)assert.equal(assembleRocketModule(stage,{stage:'installed'},bag).moved,1);
 assert.deepEqual(bag,{metal:2,alloy:0,crystal:1});assert.equal(assembleRocketModule(3,{stage:'installed'},bag).error,'full');
});
test('shared base actions respect range, installed sample and ownership of personal ingredients',()=>{
 const m=createMatch(),a=addPlayer(m,'a'),b=addPlayer(m,'b'),core=m.units.find(p=>p.kind==='relay');
 const cmd={type:'rocket-module'};a.bag.alloy=6;a.bag.crystal=3;a.bag.metal=6;
 Object.assign(a,{x:core.x+core.w/2,y:core.y+core.h+10});assert.equal(applyCommand(m,a,cmd).error,'analyzer-required');m.expedition.stage='installed';
 Object.assign(b,{x:200,y:200});assert.equal(applyCommand(m,b,cmd).error,'out-of-range');
 for(let i=0;i<3;i++)assert.equal(applyCommand(m,a,cmd).error,null);
 assert.equal(m.rocketModules,3);assert.equal(applyCommand(m,a,cmd).error,'full');assert.equal(b.bag.alloy,0);
});
