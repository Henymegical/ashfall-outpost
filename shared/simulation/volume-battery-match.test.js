import test from 'node:test';import assert from 'node:assert/strict';
import {createMatch,addPlayer,applyCommand,stepMatch} from './match.js';
import {serializeVolumeMatch} from './volume-match.js';
import {unit,supply,volumeBuildAvailable} from './factory.js';
import {parseCommand} from '../protocol/index.js';
import {projectMatch,projectedUnitValue} from '../protocol/match-state.js';
import {volumeBatteryEnergy,VOLUME_BATTERY_ENERGY_KJ} from './volume-power.js';

test('planet battery unlock is witnessed or test-only, craft consumes assembled cells, charge persists and wire quantizes kJ',()=>{
 const m=createMatch(0,7,{volume:true}),a=addPlayer(m,'local');let id=1;const command=(type,fields)=>applyCommand(m,a,parseCommand({type,id:id++,...fields}));
 assert.equal(volumeBuildAvailable('battery',m.research.volume),false);assert.equal(command('build',{kind:'battery',x:3136,y:3040,dir:0,portLane:0}).error,'unavailable');
 m.research.volume.autoIronDelivered=29;assert.equal(volumeBuildAvailable('battery',m.research.volume),false);m.research.volume.autoIronDelivered=30;assert.ok(volumeBuildAvailable('battery',m.research.volume));
 Object.assign(a.bag,{iron:4,copper:2,cell:2});const initial=a.stock.battery;assert.equal(command('craft',{kind:'battery',quantity:1}).moved,1);assert.equal(a.stock.battery,initial+1);assert.equal(a.bag.cell,0);assert.equal(a.bag.iron,0);assert.equal(a.bag.copper,0);
 const gen={...unit('machine',3040,2944),volumeGrid:true,id:'qa-gen'};m.units.push(gen);m.unitsById.set(gen.id,gen);supply(m.units);assert.equal(command('build',{kind:'battery',x:3136,y:3040,dir:0,portLane:0}).error,null);const battery=m.units.find(p=>p.kind==='battery');assert.ok(battery.volumeBatteryFormat==='kj1');assert.equal(battery.elapsed,0);
 for(let t=0;t<27;t++)stepMatch(m,50);assert.ok(battery.elapsed>50&&battery.elapsed<100);assert.equal(projectedUnitValue(battery,'elapsed'),Math.floor(battery.elapsed));assert.equal(projectMatch(m).units[[...m.unitsById].find(([,p])=>p===battery)[0]].elapsed,Math.floor(battery.elapsed));
 const saved=serializeVolumeMatch(m),restored=createMatch(0,7,{volume:true,raw:JSON.parse(JSON.stringify(saved))});assert.equal(volumeBatteryEnergy(restored.units.find(p=>p.kind==='battery')),battery.elapsed);const invalid=JSON.parse(JSON.stringify(saved));invalid.units.find(p=>p.kind==='battery').elapsed=VOLUME_BATTERY_ENERGY_KJ+99999;assert.equal(createMatch(0,7,{volume:true,raw:invalid}).units.find(p=>p.kind==='battery').elapsed,VOLUME_BATTERY_ENERGY_KJ);delete invalid.units.find(p=>p.kind==='battery').volumeBatteryFormat;assert.equal(createMatch(0,7,{volume:true,raw:invalid}).units.find(p=>p.kind==='battery').elapsed,0);
});
test('an existing test expedition receives newly released accumulator kits only once, without changing research',()=>{
 const m=createMatch(0,7,{volume:true,volumeTestAccess:true}),p=addPlayer(m,'local');assert.equal(p.stock.battery,5);const old=serializeVolumeMatch(m);delete old.testBatteryIssued;old.players.local.stock.battery=0;const refreshed=createMatch(0,7,{volume:true,raw:old,volumeTestAccess:true}),q=addPlayer(refreshed,'local');assert.equal(q.stock.battery,5);assert.equal(refreshed.research.volume.autoIronDelivered,0);q.stock.battery=3;const actual=createMatch(0,7,{volume:true,raw:serializeVolumeMatch(refreshed),volumeTestAccess:true});assert.equal(addPlayer(actual,'local').stock.battery,3);
});
