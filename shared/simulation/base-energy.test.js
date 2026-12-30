import {test} from 'node:test';
import assert from 'node:assert/strict';
import {unit,supply,advanceEnergy,tick,createStock} from './factory.js';
import {RESERVE_CAPACITY,DAMPENER_INTERVAL,DAMPENER_FACTOR,dampenerFactor,reserveTime} from './base-energy.js';
import {craft,depositResource,capacity} from './inventory.js';
import {stepSurfaceEnemy,createSurfaceEcology} from './surface-ecology.js';
import {createMatch,addPlayer,applyCommand,stepMatch} from './match.js';
import {createTerrain,withTerrain} from './terrain.js';
import {projectMatch} from '../protocol/match-state.js';
import {readSnapshot,parseCommand} from '../protocol/index.js';

test('reserve charges only from a real generator and drains sequentially during outage',()=>{
 const core=unit('relay',0,0),gen=unit('machine',128,0),a=unit('battery',192,0),b=unit('battery',256,0),turret=unit('turret',320,0),nodes=[core,gen,a,b,turret];
 assert.ok(supply(nodes));advanceEnergy(nodes,RESERVE_CAPACITY,true);assert.equal(a.elapsed,0);
 advanceEnergy(nodes,RESERVE_CAPACITY);assert.equal(a.elapsed,RESERVE_CAPACITY);assert.equal(b.elapsed,RESERVE_CAPACITY);assert.equal(reserveTime(nodes),90000);
 gen.enabled=false;assert.ok(supply(nodes));assert.ok(advanceEnergy(nodes,44000));assert.equal(a.elapsed,1000);assert.equal(b.elapsed,45000);assert.ok(turret.powered);
 assert.ok(advanceEnergy(nodes,2000));assert.equal(a.elapsed,0);assert.equal(b.elapsed,44000);
 core.enabled=false;assert.equal(advanceEnergy(nodes,1000),false);assert.equal(b.elapsed,44000);
 core.enabled=true;assert.equal(advanceEnergy(nodes,44000),false);assert.equal(b.elapsed,0);assert.equal(turret.powered,false);
});
test('dampener accepts conveyor crystal, only spends near enemies, slows without stacking and preserves charge when unpowered',()=>{
 const p=unit('dampener',64,0),belt=unit('belt',32,0,0),nodes=[p,belt];belt.ore=0;belt.crystal=1;assert.equal(capacity(p,'crystal'),8);assert.ok(supply(nodes,true));tick(nodes,900,[],{},[]);assert.equal(p.crystal,1);assert.equal(p.elapsed,0);
 const enemy={x:170,y:32,health:3};tick(nodes,50,[],{},[enemy]);assert.equal(p.elapsed,DAMPENER_INTERVAL-50);assert.equal(p.crystal,0);assert.equal(dampenerFactor(enemy,nodes),DAMPENER_FACTOR);
 const p2={...p,x:96};assert.equal(dampenerFactor(enemy,[p,p2]),DAMPENER_FACTOR);assert.equal(dampenerFactor({x:500,y:32},nodes),1);
 tick(nodes,100,[],{},[]);assert.equal(p.elapsed,DAMPENER_INTERVAL-50);supply(nodes,false);tick(nodes,100,[],{},[enemy]);assert.equal(p.elapsed,DAMPENER_INTERVAL-50);assert.equal(dampenerFactor(enemy,nodes),1);
});
test('two new base investments have actual recipes, stock, placement and authoritative power state',()=>{
 const m=createMatch(0,54),a=addPlayer(m,'a');Object.assign(a.bag,{metal:20,alloy:10,crystal:15});
 for(const kind of ['battery','dampener']){assert.ok(parseCommand({type:'craft',id:1,kind,quantity:1}));assert.equal(applyCommand(m,a,{type:'craft',kind,quantity:1}).moved,1);}
 Object.assign(a,{x:1120,y:1010});assert.equal(applyCommand(m,a,{type:'build',kind:'battery',x:1024,y:928,dir:2,portLane:0}).error,null);assert.equal(applyCommand(m,a,{type:'build',kind:'dampener',x:1248,y:896,dir:2,portLane:0}).error,null);assert.equal(applyCommand(m,a,{type:'build',kind:'machine',x:1344,y:960,dir:2,portLane:0}).error,null);
 const battery=m.units.find(p=>p.kind==='battery'),gen=m.units.find(p=>p.kind==='machine'),id=[...m.unitsById].find(([,u])=>u===gen)[0];
 for(let i=0;i<20;i++)stepMatch(m);assert.equal(battery.elapsed,1000);assert.ok(m.online);
 Object.assign(a,{x:1320,y:1020});assert.equal(applyCommand(m,a,{type:'power',unitId:id}).error,null);assert.ok(m.online);stepMatch(m);assert.equal(battery.elapsed,950);
 const snap=readSnapshot(projectMatch(m),'a');assert.ok(snap.online);assert.equal(Object.values(snap.units).find(p=>p.kind==='battery').elapsed,950);assert.equal(snap.stock.dampener,5);
});
test('filtered warehouse feeder pulls one real resource and routes it onto a belt without deleting other cargo',()=>{
 const source=unit('crate',0,0),loader=unit('feeder',64,0,0),belt=unit('belt',96,0,0),target=unit('crate',128,0),nodes=[source,loader,belt,target];
 source.crystal=3;source.ore=2;loader.filter='crystal';supply(nodes,true);tick(nodes,900);assert.equal(source.crystal,2);assert.equal(source.ore,2);assert.equal(belt.crystal,1);tick(nodes,900);assert.equal(target.crystal,1);tick(nodes,900);tick(nodes,900);tick(nodes,900);tick(nodes,900);assert.equal(target.crystal,3);
 loader.filter='ore';tick(nodes,900);tick(nodes,900);tick(nodes,900);tick(nodes,900);assert.equal(target.ore,2);assert.equal(source.ore,0);assert.equal(source.crystal,0);
 const total=nodes.reduce((n,p)=>n+p.ore+p.crystal,0);assert.equal(total,5);supply(nodes,false);source.ore=1;tick(nodes,900);assert.equal(source.ore,1);
});
