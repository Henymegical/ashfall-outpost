import { defineTypes, MapSchema, Schema, StateView, view } from '@colyseus/schema';
import {
  enemyFields, matchFields, naturalFields, playerFields, roundFields, unitFields,
} from '../shared/protocol/index.js';
import { projectMatch,projectedUnitValue } from '../shared/protocol/match-state.js';
import { slots } from '../shared/simulation/factory.js';
import { resourceKeys } from '../shared/simulation/inventory.js';

const fieldsOfType = (fields, type) => Object.fromEntries(fields.map(key => [key, type]));
class StockState extends Schema {}
defineTypes(StockState, fieldsOfType(slots, 'number'));

class BagState extends Schema {}
defineTypes(BagState, { ...fieldsOfType(resourceKeys, 'number'), stock: StockState });

class PlayerState extends Schema {}
defineTypes(PlayerState, {
  x: 'float32', y: 'float32', facingX: 'float32', facingY: 'float32', moving: 'boolean',
  connected: 'boolean', zone: 'string', caveSector:'uint8',passageDepth:'uint8',passageSide:'string', health: 'uint8', equipped: 'boolean', miningKind: 'string', miningMaterial:'string',
  miningElapsed: 'uint16', suitLevel:'uint8', cutterLevel:'uint8', aimUntil: 'number', flashUntil: 'number', aimX: 'float32', aimY: 'float32', moveAck:'number',
});

class UnitState extends Schema {}
defineTypes(UnitState, {
  kind: 'string', volumeGrid:'boolean', x: 'uint16', y: 'uint16', w: 'uint16', h: 'uint16', dir: 'uint8', portLane: 'uint8',
  inDir: 'uint8', powered: 'boolean', enabled: 'boolean', elapsed: 'uint16', hp: 'uint8', maxHp: 'uint8', thermalD: 'int16',
  flashUntil: 'number', aimAngle: 'float32', filter:'string',process:'string',routeTo:'string',freightLevel:'uint8',freightDepth:'uint8',freightCount:'uint8',missionStage:'uint8', ...fieldsOfType(resourceKeys, 'uint16'),
});

class EnemyState extends Schema {}
defineTypes(EnemyState, {
  x: 'float32', y: 'float32', dx: 'float32', dy: 'float32', moving: 'boolean', health: 'uint8',
  attackAt: 'number', flashUntil: 'number',kind:'string',raid:'boolean',maxHealth:'uint8',windupStart:'number',windupUntil:'number',lastAttackAt:'number',aimX:'float32',aimY:'float32',
});

class RoundState extends Schema {}
defineTypes(RoundState, {
  x: 'float32', y: 'float32', endX: 'float32', endY: 'float32', time: 'number', duration: 'float32', source: 'string', ownerId:'string',commandId:'number',
});

class NaturalState extends Schema {}
defineTypes(NaturalState, { hp: 'uint8', flashUntil: 'number' });

class CaveActivityState extends Schema {
 constructor(){super();this.enemies=new MapSchema();}
}
defineTypes(CaveActivityState,{order:'string',enemies:{map:'string'},events:'string',industry:'string'});

export class RoomState extends Schema {
  constructor() {
    super();
    for (const key of ['players', 'units', 'enemies', 'rounds', 'natural', 'reserves', 'bags', 'caveLevels','caveActivity','surfaceCarriers','volumeActors','volumeEnemies','volumeShots']) {
      this[key] = new MapSchema();
    }
  }
}

defineTypes(RoomState, {
  version: 'uint16', epoch: 'number', time: 'number', phase: 'string', wave: 'uint16', nextWaveAt: 'number', cave:'string',surface:'string',research:'string',
  worldMode:'string',volumeSeed:'uint32',volumeRevision:'number',volumeRift:'string',volumeHaulRoute:'string',volumeHaul:'string',volumeActors:{map:'string'},volumeEnemies:{map:'string'},volumeShots:{map:'string'},
  coreHealth: 'uint8', online: 'boolean', powerOverride: 'boolean', hasCore: 'boolean',threatLevel:'uint8', players: { map: PlayerState },
  units: { map: UnitState }, enemies: { map: EnemyState }, rounds: { map: RoundState },
  natural: { map: NaturalState }, reserves: { map: 'uint8' }, bags: { map: BagState }, caveLevels: { map: 'string' }, caveActivity:{map:CaveActivityState},surfaceCarriers:{map:'string'},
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
  state.worldMode=match.volumeWorld?'volume':'legacy';
  if(match.volumeWorld){
    state.volumeSeed=match.volumeWorld.seed;state.volumeRevision=match.volumeRevision;
    if(state.volumeRift!==source.volumeRift)state.volumeRift=source.volumeRift;if(state.volumeHaulRoute!==source.volumeHaulRoute)state.volumeHaulRoute=source.volumeHaulRoute;if(state.volumeHaul!==source.volumeHaul)state.volumeHaul=source.volumeHaul;
    for(const field of ['volumeEnemies','volumeShots']){for(const id of state[field].keys())if(!Object.hasOwn(source[field],id))state[field].delete(id);for(const [id,value] of Object.entries(source[field]))if(state[field].get(id)!==value)state[field].set(id,value);}
    for(const id of state.volumeActors.keys())if(!match.players.has(id))state.volumeActors.delete(id);
    for(const [id,value] of Object.entries(source.volumeActors))if(state.volumeActors.get(id)!==value)state.volumeActors.set(id,value);
  }
  assignFields(state, source, ['version', 'cave','surface','research', ...matchFields]);
  for(const sector of state.caveLevels.keys())if(!Object.hasOwn(source.caveLevels,sector))state.caveLevels.delete(sector);
  for(const [sector,encoded] of Object.entries(source.caveLevels))if(state.caveLevels.get(sector)!==encoded)state.caveLevels.set(sector,encoded);
  for(const sector of state.caveActivity.keys())if(!Object.hasOwn(source.caveActivity,sector))state.caveActivity.delete(sector);
  for(const [sector,raw] of Object.entries(source.caveActivity)){
    let floor=state.caveActivity.get(sector);if(!floor){floor=new CaveActivityState();state.caveActivity.set(sector,floor);}
    for(const field of ['order','events','industry'])if(floor[field]!==raw[field])floor[field]=raw[field];
    for(const id of floor.enemies.keys())if(!Object.hasOwn(raw.enemies,id))floor.enemies.delete(id);
    for(const [id,value] of Object.entries(raw.enemies))if(floor.enemies.get(id)!==value)floor.enemies.set(id,value);
  }
  for(const id of state.surfaceCarriers.keys())if(!Object.hasOwn(source.surfaceCarriers,id))state.surfaceCarriers.delete(id);
  for(const [id,value] of Object.entries(source.surfaceCarriers))if(state.surfaceCarriers.get(id)!==value)state.surfaceCarriers.set(id,value);
  syncEntities(state.players, source.players, PlayerState, playerFields);
  syncUnitEntities(state.units,match.unitsById);
  syncEntities(state.enemies, source.enemies, EnemyState, enemyFields);
  syncEntities(state.rounds, source.rounds, RoundState, roundFields);
  syncEntities(state.natural, source.natural, NaturalState, naturalFields);
  for(const id of state.reserves.keys())if(!Object.hasOwn(source.reserves,id))state.reserves.delete(id);
  for (const [id, reserve] of Object.entries(source.reserves)) if(state.reserves.get(id)!==reserve)state.reserves.set(id, reserve);
  for (const [id, personal] of Object.entries(source.bags)) {
    const bag = state.bags.get(id);
    assignFields(bag, personal, resourceKeys);
    assignFields(bag.stock, personal.stock, slots);
  }
}
