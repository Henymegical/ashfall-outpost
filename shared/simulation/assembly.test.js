import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ASSEMBLY,assemblyState,setAssemblyProcess} from './materials.js';
import {unit,supply,tick} from './factory.js';
import {depositResource,withdrawResource,acceptsDeposit} from './inventory.js';
import {createMatch,addPlayer,applyCommand} from './match.js';
import {parseCommand,readSnapshot} from '../protocol/index.js';
import {projectMatch} from '../protocol/match-state.js';

test('physical industrial chain moves mined ore through furnace, wire press, circuit assembly and warehouse',()=>{
 const furnace=unit('furnace',0,0,0),wire=unit('assembler',64,0,0),circuit=unit('assembler',128,0,0),warehouse=unit('crate',192,0,0);
 const units=[furnace,wire,circuit,warehouse];setAssemblyProcess(circuit,'circuit');supply(units,true);
 const ore={cuprite:2,resonite:1};for(const [k,n] of Object.entries(ore))assert.equal(depositResource(furnace,ore,k),n);
 const parts={silicon:1,contact:1};for(const [k,n] of Object.entries(parts))assert.equal(depositResource(circuit,parts,k),n);
 for(let i=0;i<450;i++)tick(units,50);
 assert.equal(warehouse.circuit,1);assert.equal(circuit.wire,1);assert.equal(circuit.contact,0);assert.equal(circuit.silicon,0);assert.equal(furnace.copper,0);assert.equal(wire.copper,0);
 const bag={};assert.equal(withdrawResource(warehouse,bag,'circuit',1),1);assert.equal(bag.circuit,1);
});

test('stations preserve ingredients on process switch, pause without power, block a full output atomically',()=>{
 const station=unit('assembler',0,0),bag={copper:2,tin:1,iron:2,alloy:1};supply([station],true);
 assert.equal(depositResource(station,bag,'copper',1),1);assert.equal(depositResource(station,bag,'tin',1),0);
 tick([station],1500);assert.equal(station.elapsed,1500);assert.ok(setAssemblyProcess(station,'contact'));assert.equal(station.elapsed,0);assert.equal(station.copper,1);
 assert.equal(depositResource(station,bag,'tin',1),1);station.contact=7;tick([station],5000);assert.equal(station.copper,1);assert.equal(station.tin,1);assert.equal(station.contact,7);assert.equal(assemblyState(station).full,true);
 station.contact=6;tick([station],2000);supply([station],false);tick([station],5000);assert.equal(station.elapsed,2000);supply([station],true);tick([station],3000);assert.equal(station.contact,8);assert.equal(station.copper,0);assert.equal(station.tin,0);
 for(const r of ASSEMBLY){assert.ok(setAssemblyProcess(station,r.id));assert.ok(Object.keys(r.input).every(k=>acceptsDeposit(station,k)));}
});

test('assembly target and recipe are server validated and one player cannot submit remotely or mutate another buffer',()=>{
 const m=createMatch(0,10000),a=addPlayer(m,'a'),b=addPlayer(m,'b'),station=unit('assembler',a.x,a.y+32);station.id='new-assembly';m.unitsById.set(station.id,station);
 const command={type:'assembly-process',id:1,unitId:station.id,process:'mechanism'};
 assert.deepEqual(parseCommand(command),command);assert.equal(parseCommand({...command,process:'unknown'}),null);
 assert.equal(applyCommand(m,a,command).error,null);assert.equal(station.process,'mechanism');assert.equal(readSnapshot(projectMatch(m),'a').units[station.id].process,'mechanism');
 Object.assign(b,{x:300,y:300});assert.equal(applyCommand(m,b,{...command,process:'wire'}).error,'out-of-range');assert.equal(station.process,'mechanism');
 a.zone='cave';assert.equal(applyCommand(m,a,{...command,process:'wire'}).error,'wrong-zone');assert.equal(station.process,'mechanism');
});
