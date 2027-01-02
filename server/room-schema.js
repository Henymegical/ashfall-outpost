import { defineTypes, MapSchema, Schema, StateView, view } from '@colyseus/schema';
import {
  matchFields, naturalFields, playerFields, unitFields,
} from '../shared/protocol/index.js';
import { projectMatch,projectedUnitValue } from '../shared/protocol/match-state.js';
import { slots } from '../shared/simulation/factory.js';
import { resourceKeys } from '../shared/simulation/inventory.js';
import {VOLUME_AUTO_WITNESS_FIELDS} from '../shared/simulation/volume-auto-witness.js';

const fieldsOfType = (fields, type) => Object.fromEntries(fields.map(key => [key, type]));
class StockState extends Schema {}
defineTypes(StockState, fieldsOfType(slots, 'number'));

class BagState extends Schema {}
defineTypes(BagState, { ...fieldsOfType(resourceKeys, 'number'), stock: StockState });

class PlayerState extends Schema {}
defineTypes(PlayerState, {
  x: 'float32', y: 'float32', facingX: 'float32', facingY: 'float32', moving: 'boolean',
  connected: 'boolean', zone: 'string', health: 'uint8', equipped: 'boolean', miningKind: 'string', miningMaterial:'string',
  miningElapsed: 'uint16', suitLevel:'uint8', cutterLevel:'uint8', aimUntil: 'number', flashUntil: 'number', aimX: 'float32', aimY: 'float32', moveAck:'number',
});

class UnitState extends Schema {}
defineTypes(UnitState, {
  kind: 'string', volumeGrid:'boolean', x: 'uint16', y: 'uint16', w: 'uint16', h: 'uint16', dir: 'uint8', portLane: 'uint8',
  inDir: 'uint8', powered: 'boolean', enabled: 'boolean', industryHeld: 'boolean', elapsed: 'uint16', hp: 'uint8', maxHp: 'uint8', thermalD: 'int16',
  flashUntil: 'number', aimAngle: 'float32', filter:'string',process:'string',missionStage:'uint8', ...fieldsOfType(resourceKeys, 'uint16'),...fieldsOfType(Object.values(VOLUME_AUTO_WITNESS_FIELDS),'uint16'),
});

class NaturalState extends Schema {}
defineTypes(NaturalState, { hp: 'uint8', flashUntil: 'number' });

export class RoomState extends Schema {
  constructor() {
    super();
    for (const key of ['players', 'units', 'natural', 'reserves', 'bags','volumeActors','volumeEnemies','volumeShots']) {
      this[key] = new MapSchema();
    }
  }
}

defineTypes(RoomState, {
  version: 'uint16', epoch: 'number', time: 'number', solarClock:'number', phase: 'string', wave: 'uint16', nextWaveAt: 'number', raidFocus:'string',research:'string',
  worldMode:'string',volumeSeed:'uint32',volumeRevision:'number',volumeRift:'string',volumeEcology:'string',volumeHaulRoute:'string',volumeHaul:'string',volumeActors:{map:'string'},volumeEnemies:{map:'string'},volumeShots:{map:'string'},
  coreHealth: 'uint8', online: 'boolean', powerOverride: 'boolean', hasCore: 'boolean',threatLevel:'uint8', players: { map: PlayerState },
  units: { map: UnitState },
  natural: { map: NaturalState }, reserves: { map: 'uint8' }, bags: { map: BagState },
});
view()(RoomState.prototype, 'bags');

function assignFields(target, source, fields) {
  for (const key of fields) {const value=source[key];if(value!==undefined&&target[key]!==value)target[key]=value;}
}

function syncEntities(collection, entities, Type, fields) {
  for (const id of collection.keys()) if (!Object.hasOwn(entities, id)) collection.delete(id);
  for (const [id, item] of Object.entries(entities)) {
    let target=collection.get(id);if(!target){target=new Type();collection.set(id,target);}
    assignFields(target,item,fields);
  }
}

function syncUnitEntities(collection,unitsById){
 for(const id of collection.keys())if(!unitsById.has(id))collection.delete(id);
 for(const [id,unit] of unitsById){
  let target=collection.get(id);if(!target){target=new UnitState();collection.set(id,target);}
  for(const key of unitFields){const value=projectedUnitValue(unit,key);if(value!==undefined&&target[key]!==value)target[key]=value;}
 }
}
export function addPlayerView(state, client, player) {
  const bag = new BagState();
  bag.stock = new StockState();
  assignFields(bag, player.bag, resourceKeys);
  assignFields(bag.stock, player.stock, slots);
  state.bags.set(client.sessionId, bag);
  client.view = new StateView();
  client.view.add(bag);
}

export function syncRoomState(state, match) {
  const source = projectMatch(match,{includeUnits:false});
  state.worldMode='volume';
  if(match.volumeWorld){
    state.volumeSeed=match.volumeWorld.seed;state.volumeRevision=match.volumeRevision;
    if(state.volumeEcology!==source.volumeEcology)state.volumeEcology=source.volumeEcology;if(state.volumeRift!==source.volumeRift)state.volumeRift=source.volumeRift;if(state.volumeHaulRoute!==source.volumeHaulRoute)state.volumeHaulRoute=source.volumeHaulRoute;if(state.volumeHaul!==source.volumeHaul)state.volumeHaul=source.volumeHaul;
    for(const field of ['volumeEnemies','volumeShots']){for(const id of state[field].keys())if(!Object.hasOwn(source[field],id))state[field].delete(id);for(const [id,value] of Object.entries(source[field]))if(state[field].get(id)!==value)state[field].set(id,value);}
    for(const id of state.volumeActors.keys())if(!match.players.has(id))state.volumeActors.delete(id);
    for(const [id,value] of Object.entries(source.volumeActors))if(state.volumeActors.get(id)!==value)state.volumeActors.set(id,value);
  }
  assignFields(state, source, ['version','raidFocus','research', ...matchFields]);
  syncEntities(state.players, source.players, PlayerState, playerFields);
  syncUnitEntities(state.units,match.unitsById);
  syncEntities(state.natural, source.natural, NaturalState, naturalFields);
  for(const id of state.reserves.keys())if(!Object.hasOwn(source.reserves,id))state.reserves.delete(id);
  for (const [id, reserve] of Object.entries(source.reserves)) if(state.reserves.get(id)!==reserve)state.reserves.set(id, reserve);
  for (const [id, personal] of Object.entries(source.bags)) {
    const bag = state.bags.get(id);
    assignFields(bag, personal, resourceKeys);
    assignFields(bag.stock, personal.stock, slots);
  }
}
