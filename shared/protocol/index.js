import { slots } from '../simulation/factory.js';
import { resourceKeys } from '../simulation/inventory.js';

export const PROTOCOL_VERSION = 3;
export const ROOM_NAME = 'outpost';
export const COMMAND_MESSAGE = 'command';
export const RESULT_MESSAGE = 'command-result';
export const MOVE = 'move';
export const TRANSFER = 'transfer';

const integer = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;
const entityId = value => typeof value === 'string' && value.length > 0 && value.length <= 64;
const point = (x, y) => [x, y].every(n => Number.isFinite(n) && Math.abs(n) <= 8192);

export function parseCommand(value) {
  if (!value || typeof value !== 'object') return null;
  const { type, id, x, y, unitId, direction, resource, quantity, kind, dir, portLane, targetId } = value;
  if (type === MOVE && integer(x, -1, 1) && integer(y, -1, 1)) return { type, x, y };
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
      return slots.includes(kind) && integer(x, 0, 4096) && integer(y, 0, 4096) &&
        integer(dir, 0, 3) && integer(portLane, 0, 3) ? { type, id, kind, x, y, dir, portLane } : null;
    case 'rotate':
    case 'demolish':
    case 'power':
      return entityId(unitId) ? { type, id, unitId } : null;
    case 'fire':
      return point(x, y) ? { type, id, x, y } : null;
    case 'mine':
      return targetId === null || entityId(targetId) ? { type, id, targetId } : null;
    case 'mine-stop':
    case 'mine-cancel':
    case 'equip':
    case 'repair':
    case 'power-all':
    case 'start-wave':
    case 'door':
    case 'cave-door':
    case 'cave-interact':
    case 'scanner':
    case 'facility-reset':
    case 'restart':
      return { type, id };
    default:
      return null;
  }
}

export const playerFields = [
  'x', 'y', 'facingX', 'facingY', 'moving', 'connected', 'zone', 'health', 'equipped',
  'miningElapsed', 'miningKind', 'aimUntil', 'flashUntil', 'aimX', 'aimY',
];
export const unitFields = [
  'kind', 'x', 'y', 'w', 'h', 'dir', 'portLane', 'inDir', 'powered', 'enabled', 'elapsed',
  'hp', 'maxHp', 'flashUntil', 'aimAngle', ...resourceKeys,
];
export const enemyFields = ['x', 'y', 'dx', 'dy', 'moving', 'health', 'attackAt', 'flashUntil'];
export const roundFields = ['x', 'y', 'endX', 'endY', 'time', 'duration', 'source'];
export const naturalFields = ['hp', 'flashUntil'];
export const matchFields = ['epoch', 'time', 'phase', 'wave', 'nextWaveAt', 'coreHealth', 'online', 'hasCore'];

const selectFields = (source, fields) => Object.fromEntries(fields.map(field => [field, source[field]]));
const selectEntities = (source, fields) => Object.fromEntries(
  Object.entries(source).map(([id, entity]) => [id, selectFields(entity, fields)]),
);

export function readSnapshot(state, playerId) {
  const personal = state.bags?.[playerId];
  return {
    version: state.version,
    ...selectFields(state, matchFields),
    players: selectEntities(state.players, playerFields),
    units: selectEntities(state.units, unitFields),
    enemies: selectEntities(state.enemies, enemyFields),
    rounds: selectEntities(state.rounds, roundFields),
    natural: selectEntities(state.natural, naturalFields),
    reserves: { ...state.reserves },
    cave: JSON.parse(state.cave || '{}'),
    bag: personal ? selectFields(personal, resourceKeys) : null,
    stock: personal ? selectFields(personal.stock, slots) : null,
  };
}
