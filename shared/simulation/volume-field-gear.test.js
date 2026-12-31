import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createMatch,addPlayer,applyCommand} from './match.js';
import {unit,supply} from './factory.js';
import {volumeUnitCenter} from './volume-grid.js';
import {createVolumePlayer} from './planet-volume-player.js';
import {vadd,vnorm,vscale} from './planet-volume.js';
import {serializeVolumeMatch} from './volume-match.js';
import {gearDamage,gearMiningTime} from './expedition-gear.js';
import {VOLUME_FIELD_GEAR,volumeFieldGearState} from './volume-field-gear.js';

test('existing spherical relay upgrades only after verified physical milestones and real power, debits one personal bag, and saves',()=>{
 const m=createMatch(0,7,{volume:true}),a=addPlayer(m,'a'),b=addPlayer(m,'b'),relay=m.units.find(p=>p.kind==='relay'),id=[...m.unitsById].find(([,p])=>p===relay)[0];
 const point=volumeUnitCenter(m.volumeWorld,relay);a.volumeActor=createVolumePlayer(m.volumeWorld,{position:vadd(point,vscale(vnorm(point),3))});a.zone='surface';
 const generator={...unit('machine',3072,3008),volumeGrid:true};m.units.push(generator);m.unitsById.set('gear-generator',generator);supply(m.units);assert.ok(relay.powered);
 const costs=VOLUME_FIELD_GEAR.cutter.cost;
 for(const [k,n] of Object.entries(costs))a.bag[k]=n;
 const before={...a.bag},peer={...b.bag},command={type:'gear-upgrade',unitId:id,kind:'cutter'};
 assert.equal(applyCommand(m,a,command).error,'research-incomplete');assert.deepEqual(a.bag,before);
 Object.assign(m.research.volume,{handMined:8,depth:150,returnedSurveys:1});
 m.powerOverride=true;assert.equal(applyCommand(m,a,command).error,'no-power');m.powerOverride=false;
 a.bag.iron=0;assert.equal(applyCommand(m,a,command).error,'materials');a.bag.iron=1;
 assert.equal(applyCommand(m,a,command).error,null);assert.equal(a.gear.cutter,1);assert.equal(gearMiningTime(a.gear),880);assert.deepEqual(b.bag,peer);assert.equal(b.gear.cutter,0);assert.ok(Object.keys(costs).every(k=>a.bag[k]===0));assert.equal(applyCommand(m,a,command).error,'gear-complete');
 const saved=serializeVolumeMatch(m),loaded=createMatch(0,7,{volume:true,raw:saved});assert.equal(addPlayer(loaded,'a').gear.cutter,1);
});
test('suit recipe needs actual industrial chain and produces only first-level protection',()=>{
 const relay={kind:'relay',hp:100,powered:true,enabled:true},furnace={kind:'furnace',hp:3,powered:true,enabled:true},bag={metal:4,fiber:4,membrane:2},units=[relay,furnace],evidence={smelted:4,factoryExported:4,storedByBelt:4};
 const ready=volumeFieldGearState('suit',{suit:0},evidence,units,bag,{station:relay});assert.equal(ready.ready,true);assert.equal(ready.stage,'Промышленная цепочка');assert.equal(volumeFieldGearState('suit',{suit:0},evidence,units,bag,{station:relay,powerOverride:true}).ready,false);
 assert.equal(gearDamage({suit:1},20),16);assert.equal(volumeFieldGearState('suit',{suit:1},evidence,units,bag,{station:relay}).complete,true);
});
