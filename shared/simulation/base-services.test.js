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
 const bag={metal:8,alloy:6,crystal:6};assert.equal(assembleRocketModule(0,{stage:'delivered'},bag).error,'analyzer-required');
 for(let stage=0;stage<3;stage++)assert.equal(assembleRocketModule(stage,{stage:'installed'},bag).moved,1);
 assert.deepEqual(bag,{metal:2,alloy:0,crystal:1});assert.equal(assembleRocketModule(3,{stage:'installed'},bag).error,'materials');
});
test('shared base actions respect range, installed sample and ownership of personal ingredients',()=>{
 const m=createMatch(),a=addPlayer(m,'a'),b=addPlayer(m,'b'),core=m.units.find(p=>p.kind==='relay');
 const cmd={type:'rocket-module'};a.bag.alloy=6;a.bag.crystal=5;a.bag.metal=6;
 Object.assign(a,{x:core.x+core.w/2,y:core.y+core.h+10});assert.equal(applyCommand(m,a,cmd).error,'analyzer-required');m.expedition.stage='installed';
 Object.assign(b,{x:200,y:200});assert.equal(applyCommand(m,b,cmd).error,'out-of-range');
 for(let i=0;i<3;i++)assert.equal(applyCommand(m,a,cmd).error,null);
 assert.equal(m.rocketModules,3);assert.equal(applyCommand(m,a,cmd).error,'materials');assert.equal(b.bag.alloy,0);
});
import {REPAIR_TIME,repairStationTarget} from './base-services.js';
test('repair station consumes ore only to repair a damaged powered base and prioritizes the core',()=>{
 const s=unit('repairbay',128,0),core=unit('relay',0,0),turret=unit('turret',128,64),far=unit('turret',600,600),base={coreHealth:120};
 const units=[s,core,turret,far];s.ore=3;turret.hp=45;far.hp=10;supply(units,true);
 assert.equal(repairStationTarget(s,units,base),core);tick(units,REPAIR_TIME-50,[],base);assert.equal(base.coreHealth,120);assert.equal(s.ore,3);
 supply(units,false);tick(units,8000,[],base);assert.equal(base.coreHealth,120);
 supply(units,true);tick(units,50,[],base);assert.equal(base.coreHealth,135);assert.equal(s.ore,2);
 tick(units,REPAIR_TIME,[],base);assert.equal(base.coreHealth,150);assert.equal(s.ore,1);
 tick(units,REPAIR_TIME,[],base);assert.equal(turret.hp,60);assert.equal(s.ore,0);assert.equal(far.hp,10);
 tick(units,REPAIR_TIME*5,[],base);assert.equal(turret.hp,60);
});
test('repair station receives real ore via a belt and cannot restore a destroyed core',()=>{
 const b=unit('belt',0,0,0),station=unit('repairbay',32,0),core=unit('relay',128,0),base={coreHealth:0};const units=[b,station,core];
 b.ore=1;supply(units,true);tick(units,900,[],base);assert.equal(station.ore,1);assert.equal(b.ore,0);
 tick(units,REPAIR_TIME,[],base);assert.equal(base.coreHealth,0);assert.equal(station.ore,1);
});

import {packMedgel,useMedgel,FIELD_MEDGEL_COOLDOWN} from './base-services.js';
test('field medgel spends the same medical charge, respects range and capacity, and heals only the carrier',()=>{
 const station=unit('medbay',0,0),a={x:32,y:80,zone:'surface',health:60,bag:{medgel:0}},b={...a,health:20,bag:{medgel:0}};
 station.fiber=5;station.elapsed=MED_READY;supply([station],false);
 assert.equal(packMedgel(station,a).error,'no-power');supply([station],true);
 assert.equal(packMedgel(station,{...a,zone:'cave'}).error,'out-of-range');
 for(let i=0;i<3;i++){tick([station],MED_READY);assert.equal(packMedgel(station,a).moved,1);assert.equal(packMedgel(station,b).error,'not-ready');}
 tick([station],MED_READY);assert.equal(packMedgel(station,a).error,'medgel-full');assert.equal(station.fiber,2);
 const crate=unit('crate',0,0);crate.medgel=7;assert.equal(withdrawResource(crate,a.bag,'medgel'),0);
 a.zone='cave';assert.equal(useMedgel(a,1000).moved,25);assert.equal(a.health,85);assert.equal(b.health,20);
 assert.equal(useMedgel(a,1001).error,'medgel-cooldown');assert.equal(withdrawResource(crate,a.bag,'medgel'),1);assert.equal(a.bag.medgel,3);
 assert.equal(useMedgel(a,1000+FIELD_MEDGEL_COOLDOWN).moved,15);assert.equal(a.health,100);
 assert.equal(useMedgel(a,9000).error,'full');assert.equal(a.bag.medgel,2);
});
test('authoritative medgel action is personal across cave transitions and cannot be duplicated',()=>{
 const m=createMatch(),a=addPlayer(m,'a'),b=addPlayer(m,'b');const station=unit('medbay',a.x,a.y+16);station.id='qa-med';station.fiber=1;station.powered=true;station.elapsed=MED_READY;m.unitsById.set(station.id,station);
 assert.equal(applyCommand(m,a,{type:'medgel-pack',unitId:station.id}).moved,1);assert.equal(applyCommand(m,b,{type:'medgel-pack',unitId:station.id}).error,'not-ready');
 a.zone='cave';a.health=45;assert.equal(applyCommand(m,a,{type:'medgel-use'}).moved,25);assert.equal(a.health,70);assert.equal(applyCommand(m,a,{type:'medgel-use'}).error,'no-medgel');assert.equal(b.bag.medgel,0);
});

import {rocketModuleRecipe} from './base-services.js';
test('three rocket stages have distinct requirements and a shortage cannot consume partial materials',()=>{
 assert.deepEqual(rocketModuleRecipe(0).cost,{alloy:2,crystal:1,metal:2});
 assert.deepEqual(rocketModuleRecipe(1).cost,{alloy:1,crystal:2,metal:3});
 assert.deepEqual(rocketModuleRecipe(2).cost,{alloy:3,crystal:2,metal:1});
 const bag={alloy:3,crystal:1,metal:4};assert.equal(assembleRocketModule(2,{stage:'installed'},bag).error,'materials');assert.deepEqual(bag,{alloy:3,crystal:1,metal:4});
});
test('nine ground preparation stages require real industrial parts and never imply launch',async()=>{
 const {ROCKET_MODULES,ROCKET_STAGES}=await import('./base-services.js');
 assert.equal(ROCKET_MODULES,9);
 const needed={};for(const r of ROCKET_STAGES)for(const [k,n] of Object.entries(r.cost))needed[k]=(needed[k]??0)+n;
 const bag={...needed};for(let n=0;n<ROCKET_MODULES;n++)assert.equal(assembleRocketModule(n,{stage:'open'},bag).moved,1);
 assert.ok(Object.values(bag).every(n=>n===0));assert.equal(assembleRocketModule(ROCKET_MODULES,{stage:'open'},bag).error,'full');
 assert.ok(ROCKET_STAGES.slice(3).every(r=>['wire','contact','mechanism','circuit','cell'].some(k=>r.cost[k])));
});
