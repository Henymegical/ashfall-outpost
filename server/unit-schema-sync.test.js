import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Encoder} from '@colyseus/schema';
import {createMatch} from '../shared/simulation/match.js';
import {unit} from '../shared/simulation/factory.js';
import {propId} from '../shared/simulation/world.js';
import {projectMatch} from '../shared/protocol/match-state.js';
import {unitFields} from '../shared/protocol/index.js';
import {RoomState,syncRoomState} from './room-schema.js';
test('direct unit synchronization preserves every wire field, mutation, replacement, deletion and idle patch',()=>{
 const m=createMatch(0,7,{volume:true}),state=new RoomState(),p={...unit('belt',3200,3104,1),volumeGrid:true};
 m.units.push(p);m.unitsById.set(propId(p),p);
 const check=()=>{syncRoomState(state,m);const expected=projectMatch(m).units;assert.equal(state.units.size,Object.keys(expected).length);for(const [id,raw] of Object.entries(expected))for(const key of unitFields)if(raw[key]!==undefined)assert.equal(state.units.get(id)[key],raw[key],id+' '+key);};
 check();const enc=new Encoder(state);enc.encodeAll();enc.discardChanges();check();assert.equal(enc.encode().byteLength,0);
 p.dir=3;p.inDir=0;p.ore=1;p.elapsed=505;p.powered=true;check();assert.ok(enc.encode().byteLength>0);enc.discardChanges();
 const id=propId(p),other={...unit('belt',3200,3104,2),volumeGrid:true};m.unitsById.set(id,other);check();m.unitsById.delete(id);check();assert.ok(!state.units.has(id));
});
