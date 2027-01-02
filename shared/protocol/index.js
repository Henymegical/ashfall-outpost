import {gridFaceAt} from '../simulation/volume-grid.js';
import {assemblyRecipe} from '../simulation/materials.js';
import { slots } from '../simulation/factory.js';
import { resourceKeys,conveyorResources } from '../simulation/inventory.js';
import {VOLUME_AUTO_WITNESS_FIELDS} from '../simulation/volume-auto-witness.js';

// Exostratum 0.1.0: the wire format contains only the spherical world.
export const PROTOCOL_VERSION = 63;
export const ROOM_NAME = 'outpost';
export const COMMAND_MESSAGE = 'command';
export const RESULT_MESSAGE = 'command-result';
export const TRANSFER = 'transfer';

const integer = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;
const entityId = value => typeof value === 'string' && value.length > 0 && value.length <= 64;

export function parseCommand(value) {
  if (!value || typeof value !== 'object') return null;
  const { type, id, x, y, unitId, direction, resource, quantity, kind, dir, portLane, targetId } = value;
  if (!integer(id, 1, Number.MAX_SAFE_INTEGER)) return null;
  switch (type) {
    case TRANSFER:
      if (!entityId(unitId) || !['deposit', 'withdraw'].includes(direction)) return null;
      if (resource === 'all' && direction === 'withdraw' && quantity === null) return { type, id, unitId, direction, resource, quantity };
      return resourceKeys.includes(resource) && (quantity === null || integer(quantity, 1, Number.MAX_SAFE_INTEGER))
        ? { type, id, unitId, direction, resource, quantity } : null;
    case 'craft':
      return slots.includes(kind) && integer(quantity, 1, 999) ? { type, id, kind, quantity } : null;
    case 'build':
      return slots.includes(kind) && Number.isSafeInteger(x) && Number.isSafeInteger(y) && gridFaceAt(x,y) &&
        integer(dir, 0, 3) && integer(portLane, 0, 3) ? { type, id, kind, x, y, dir, portLane } : null;
    case 'gear-upgrade': return entityId(unitId)&&['suit','cutter'].includes(kind)?{type,id,unitId,kind}:null;
    case 'mission-yard':return entityId(unitId)&&['start','cancel','qualify','depart'].includes(value.action)?{type,id,unitId,action:value.action}:null;
    case 'assembly-process': return entityId(unitId)&&assemblyRecipe(value.process,{volumeGrid:true})?{type,id,unitId,process:value.process}:null;
    case 'filter': return entityId(unitId)&&(resource==='auto'||conveyorResources.includes(resource))?{type,id,unitId,resource}:null;
    case 'rotate': return entityId(unitId)?{type,id,unitId,...(value.body===true?{body:true}:{})}:null;
    case 'demolish':
    case 'power':
    case 'heal':
    case 'medgel-pack':
      return entityId(unitId) ? { type, id, unitId } : null;
    case 'industry-hold':return typeof value.hold==='boolean'?{type,id,hold:value.hold}:null;
    case 'power-override':
      return typeof value.enabled==='boolean'?{type,id,enabled:value.enabled}:null;
    case 'equip':
    case 'repair':
    case 'power-all':
    case 'start-wave':
    case 'medgel-use':
    case 'restart':
      return { type, id };
    default:
      return null;
  }
}

export const playerFields = [
  'x', 'y', 'facingX', 'facingY', 'moving', 'connected', 'zone', 'health', 'equipped',
  'miningElapsed', 'miningKind','miningMaterial', 'suitLevel','cutterLevel','aimUntil', 'flashUntil', 'aimX', 'aimY', 'moveAck',
];
export const unitFields = [
  'kind', 'volumeGrid', 'x', 'y', 'w', 'h', 'dir', 'portLane', 'inDir', 'powered', 'enabled', 'industryHeld', 'elapsed',
  'hp', 'maxHp', 'thermalD', 'flashUntil', 'aimAngle', 'filter', 'process','missionStage', ...resourceKeys,...Object.values(VOLUME_AUTO_WITNESS_FIELDS),
];
export const naturalFields = ['hp', 'flashUntil'];
export const matchFields = ['epoch', 'time', 'solarClock', 'phase', 'wave', 'nextWaveAt', 'coreHealth', 'online', 'powerOverride', 'hasCore', 'threatLevel'];

const selectFields = (source, fields) => Object.fromEntries(fields.map(field => [field, source[field]]));
const selectEntities = (source, fields) => Object.fromEntries(
  Object.entries(source).map(([id, entity]) => [id, selectFields(entity, fields)]),
);

// Wire snapshots are versioned independently from the persisted spherical save.
export function readSnapshot(state, playerId) {
  const personal = state.bags?.[playerId];
  const haul=state.volumeHaul?JSON.parse(state.volumeHaul):null;
  return {
    volumeEcology:state.volumeEcology?JSON.parse(state.volumeEcology):null,
    volumeRift:state.volumeRift?JSON.parse(state.volumeRift):null,
    volumeHaul:haul?{...haul,points:JSON.parse(state.volumeHaulRoute||'[]')}:null,
    version: state.version,
    worldMode:state.worldMode,volumeSeed:state.volumeSeed,volumeRevision:state.volumeRevision,volumeActors:Object.fromEntries(Object.entries(state.volumeActors??{}).map(([id,v])=>[id,typeof v==='string'?JSON.parse(v):v])),volumeEnemies:Object.fromEntries(Object.entries(state.volumeEnemies??{}).map(([id,v])=>[id,typeof v==='string'?JSON.parse(v):v])),volumeShots:Object.fromEntries(Object.entries(state.volumeShots??{}).map(([id,v])=>[id,typeof v==='string'?JSON.parse(v):v])),
    ...selectFields(state, matchFields),
    players: selectEntities(state.players, playerFields),
    units: selectEntities(state.units, unitFields),
    natural: selectEntities(state.natural, naturalFields),
    reserves: { ...state.reserves },
    raidFocus:state.raidFocus?JSON.parse(state.raidFocus):null,research:typeof state.research==='string'?JSON.parse(state.research||'null'):null,
    bag: personal ? selectFields(personal, resourceKeys) : null,
    stock: personal ? selectFields(personal.stock, slots) : null,
  };
}
