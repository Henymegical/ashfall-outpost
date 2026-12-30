import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createGear,gearDamage,gearMiningTime,gearCrystalYield,gearRecipe,upgradeGear} from './expedition-gear.js';
import {unit,supply} from './factory.js';
import {createMatch,addPlayer,applyCommand,stepMatch} from './match.js';
import {projectMatch} from '../protocol/match-state.js';
import {parseCommand,readSnapshot} from '../protocol/index.js';

test('personal equipment is a finite recipe chain with no free upgrade, and exact old-save defaults',()=>{
 const station=unit('workbench',0,0),a={x:65,y:30,zone:'surface',health:100,gear:createGear(),bag:{metal:20,alloy:20,crystal:20,fiber:20,resonite:10,matrix:10}},b={...a,gear:createGear(),bag:{...a.bag}},expedition={stage:'available'};
 assert.equal(upgradeGear(station,a,'suit',expedition).error,'no-power');supply([station],true);
 assert.equal(upgradeGear(station,a,'suit',expedition).error,'analyzer-required');expedition.stage='installed';
 const cost=gearRecipe('suit',a.gear).cost;const before={...a.bag};assert.equal(upgradeGear(station,a,'suit',expedition).moved,1);
 for(const [k,n] of Object.entries(cost))assert.equal(a.bag[k],before[k]-n);assert.equal(b.gear.suit,0);
 assert.equal(gearDamage(createGear(),17),17);assert.equal(gearDamage(a.gear,17),14);assert.equal(upgradeGear(station,a,'suit',expedition).moved,2);assert.equal(gearDamage(a.gear,20),13);assert.equal(upgradeGear(station,a,'suit',expedition).error,'materials');
 assert.equal(upgradeGear(station,a,'cutter',expedition).moved,1);assert.equal(gearMiningTime(a.gear),880);assert.equal(gearCrystalYield(a.gear,2,3),3);
 assert.equal(upgradeGear(station,a,'cutter',expedition).moved,2);assert.equal(gearMiningTime(a.gear),715);assert.equal(gearCrystalYield(a.gear,2,3),4);assert.equal(gearCrystalYield(a.gear,1,2),2);
 assert.deepEqual(createGear({suit:100,cutter:-4}),{suit:3,cutter:0});assert.deepEqual(createGear(),{suit:0,cutter:0});
});
test('server validates workbench range, player ownership and installed analyzer; equipped state replicates',()=>{
 const m=createMatch(0,54),a=addPlayer(m,'a'),b=addPlayer(m,'b');Object.assign(a.bag,{metal:30,alloy:30,crystal:30,fiber:30,stone:10});
 Object.assign(a,{x:1120,y:1010});assert.equal(applyCommand(m,a,{type:'craft',kind:'workbench',quantity:1}).moved,1);assert.equal(applyCommand(m,a,{type:'build',kind:'workbench',x:1024,y:928,dir:2,portLane:0}).error,null);assert.equal(applyCommand(m,a,{type:'build',kind:'machine',x:1344,y:960,dir:2,portLane:0}).error,null);
 const id=[...m.unitsById].find(([,u])=>u.kind==='workbench')[0],cmd={id:1,type:'gear-upgrade',unitId:id,kind:'suit'};assert.ok(parseCommand(cmd));assert.equal(parseCommand({...cmd,kind:'max'}),null);
 m.expedition.stage='available';assert.equal(applyCommand(m,a,cmd).error,'analyzer-required');m.expedition.stage='installed';assert.equal(applyCommand(m,a,cmd).moved,1);
 Object.assign(b,{x:400,y:400});assert.equal(applyCommand(m,b,cmd).error,'out-of-range');assert.equal(b.gear.suit,0);assert.equal(readSnapshot(projectMatch(m),'b').players.a.suitLevel,1);
});
test('advanced gear uses actual manufactured parts and adds yield only from mineralized cells',async()=>{
 const {rewardExcavation}=await import('./cave-excavation.js'),{caveOreAt}=await import('./ore-geology.js'),{surveyCave}=await import('./cave-layout.js');
 const station=unit('workbench',0,0),a={x:65,y:30,zone:'surface',health:100,gear:createGear({suit:2,cutter:2}),bag:{matrix:7,mechanism:5,circuit:4,cell:3}};
 supply([station],true);assert.equal(upgradeGear(station,a,'suit',{stage:'open'}).moved,3);assert.equal(upgradeGear(station,a,'cutter',{stage:'open'}).moved,3);
 assert.deepEqual(a.bag,{matrix:0,mechanism:0,circuit:0,cell:0});assert.equal(gearDamage(a.gear,20),11);assert.equal(gearMiningTime(a.gear),605);assert.equal(upgradeGear(station,a,'suit',{stage:'open'}).error,'gear-complete');
 const layout=surveyCave(4,10000),id=layout.digSites[0].ids[0],ore=caveOreAt(layout,id),bag={};
 const reward=rewardExcavation(bag,4,id,layout,a.gear);assert.equal(reward[ore.key],ore.grade+1);assert.equal(bag[ore.key],ore.grade+1);
});
