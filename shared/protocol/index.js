import {CONTINENT_WIDTH,CONTINENT_HEIGHT} from '../simulation/geography.js';
import {freightResources,FREIGHT_BATCH} from '../simulation/freight.js';
import {assemblyRecipe} from '../simulation/materials.js';
import {MAX_CAVE_SECTOR} from '../simulation/cave-sector.js';
import { slots } from '../simulation/factory.js';
import { resourceKeys,conveyorResources } from '../simulation/inventory.js';

// Physical mine cable now also carries an authoritative portable extraction head and automatic load commands.
export const PROTOCOL_VERSION = 59;
export const ROOM_NAME = 'outpost';
export const COMMAND_MESSAGE = 'command';
export const RESULT_MESSAGE = 'command-result';
export const MOVE = 'move';
export const TRANSFER = 'transfer';

const integer = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;
const entityId = value => typeof value === 'string' && value.length > 0 && value.length <= 64;
const point = (x, y) => [x, y].every(n => Number.isFinite(n) && Math.abs(n) <= 2*Math.max(CONTINENT_WIDTH,CONTINENT_HEIGHT));

export function parseCommand(value) {
  if (!value || typeof value !== 'object') return null;
  const { type, id, x, y, unitId, direction, resource, quantity, kind, dir, portLane, targetId } = value;
  if (type === MOVE && integer(x, -1, 1) && integer(y, -1, 1)) {
    const {seq,zone,epoch,caveSector}=value;
    const level=caveSector===undefined?{}:{caveSector};
    if(caveSector!==undefined&&!integer(caveSector,1,MAX_CAVE_SECTOR))return null;
    if(seq===undefined)return {type,x,y};
    if(integer(seq,1,Number.MAX_SAFE_INTEGER)&&['surface','facility','cave','passage'].includes(zone)&&integer(epoch,0,Number.MAX_SAFE_INTEGER)){
      if(value.segments===undefined)return {type,x,y,seq,zone,epoch,...level};
      const segments=value.segments;
      if(!Array.isArray(segments)||segments.length<1||segments.length>50)return null;
      if(!segments.every(s=>s&&integer(s.x,-1,1)&&integer(s.y,-1,1)&&integer(s.ms,1,50)&&
        (s.world===undefined||point(s.world?.x,s.world?.y)&&Math.hypot(s.world.x,s.world.y)<=1.95))||
        segments.reduce((total,s)=>total+s.ms,0)!==50)return null;
      return {type,x,y,seq,zone,epoch,...level,segments:segments.map(({x,y,ms,world})=>world?{x,y,ms,world:{x:world.x,y:world.y}}:{x,y,ms})};
    }
    return null;
  }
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
      return slots.includes(kind) && integer(x, 0, CONTINENT_WIDTH-1) && integer(y, 0, CONTINENT_HEIGHT-1) &&
        integer(dir, 0, 3) && integer(portLane, 0, 3) ? { type, id, kind, x, y, dir, portLane } : null;
    case 'gear-upgrade': return entityId(unitId)&&['suit','cutter'].includes(kind)?{type,id,unitId,kind}:null;
    case 'cave-cable-place':
    case 'cave-cable-remove':
    case 'cave-probe-deploy':
    case 'cave-probe-take':
    case 'cave-probe-remove':
    case 'cave-probe-auto':
    case 'cave-probe-follow':
    case 'cave-carrier-take': {
      const {zone,epoch,caveSector,afterMoveSeq}=value;
      const needsTarget=type.startsWith('cave-probe')||type==='cave-carrier-take';
      return (!needsTarget||entityId(targetId))&&zone==='cave'&&integer(epoch,0,Number.MAX_SAFE_INTEGER)&&integer(caveSector,1,MAX_CAVE_SECTOR)&&integer(afterMoveSeq,0,Number.MAX_SAFE_INTEGER)?{type,id,...(needsTarget?{targetId}:{}),zone,epoch,caveSector,afterMoveSeq}:null;
    }
    case 'freight-load': {
      const {zone,epoch,caveSector,afterMoveSeq}=value;
      return entityId(unitId)&&freightResources.includes(resource)&&integer(quantity,1,FREIGHT_BATCH)&&zone==='cave'&&integer(epoch,0,Number.MAX_SAFE_INTEGER)&&integer(caveSector,1,MAX_CAVE_SECTOR)&&integer(afterMoveSeq,0,Number.MAX_SAFE_INTEGER)?{type,id,unitId,resource,quantity,zone,epoch,caveSector,afterMoveSeq}:null;
    }
    case 'freight-upgrade': return entityId(unitId)?{type,id,unitId}:null;
    case 'mission-yard':return entityId(unitId)&&['start','cancel','qualify','depart'].includes(value.action)?{type,id,unitId,action:value.action}:null;
    case 'assembly-process': return entityId(unitId)&&(assemblyRecipe(value.process)||assemblyRecipe(value.process,{volumeGrid:true}))?{type,id,unitId,process:value.process}:null;
    case 'dock-route': return entityId(unitId)&&(targetId===''||entityId(targetId))?{type,id,unitId,targetId}:null;
    case 'dock-recover': return entityId(targetId)?{type,id,targetId}:null;
    case 'filter': return entityId(unitId)&&(resource==='auto'||conveyorResources.includes(resource))?{type,id,unitId,resource}:null;
    case 'rotate': return entityId(unitId)?{type,id,unitId,...(value.body===true?{body:true}:{})}:null;
    case 'demolish':
    case 'power':
    case 'heal':
    case 'medgel-pack':
      return entityId(unitId) ? { type, id, unitId } : null;
    case 'fire':
      return point(x,y)?{type,id,x,y,...(value.world===true?{world:true}:{})}:null;
    case 'power-override':
      return typeof value.enabled==='boolean'?{type,id,enabled:value.enabled}:null;
    case 'cave-door':
    case 'sample-claim':
    case 'mine':
    case 'room-event':
    case 'field-collect': {
      if(['field-collect','room-event'].includes(type)&&!entityId(targetId))return null;
      if(type==='mine'&&targetId!==null&&!entityId(targetId))return null;
      const target=['field-collect','room-event','mine'].includes(type)?{targetId}:{};
      const {zone,epoch,caveSector,afterMoveSeq}=value;
      if([zone,epoch,caveSector,afterMoveSeq].every(v=>v===undefined))return {type,id,...target};
      return ['surface','cave'].includes(zone)&&integer(epoch,0,Number.MAX_SAFE_INTEGER)&&integer(caveSector,1,MAX_CAVE_SECTOR)&&integer(afterMoveSeq,0,Number.MAX_SAFE_INTEGER)
        ?{type,id,zone,epoch,caveSector,afterMoveSeq,...target}:null;
    }
    case 'mine-stop':
    case 'mine-cancel':
    case 'equip':
    case 'repair':
    case 'power-all':
    case 'start-wave':
    case 'door':
    case 'scanner':
    case 'rocket-module':
    case 'medgel-use':
    case 'facility-reset':
    case 'restart':
      return { type, id };
    default:
      return null;
  }
}

export const playerFields = [
  'x', 'y', 'facingX', 'facingY', 'moving', 'connected', 'zone', 'caveSector','passageDepth','passageSide', 'health', 'equipped',
  'miningElapsed', 'miningKind','miningMaterial', 'suitLevel','cutterLevel','aimUntil', 'flashUntil', 'aimX', 'aimY', 'moveAck',
];
export const unitFields = [
  'kind', 'volumeGrid', 'x', 'y', 'w', 'h', 'dir', 'portLane', 'inDir', 'powered', 'enabled', 'elapsed',
  'hp', 'maxHp', 'thermalD', 'flashUntil', 'aimAngle', 'filter', 'process','freightLevel','freightDepth','freightCount','routeTo','missionStage', ...resourceKeys,
];
export const enemyFields = ['x', 'y', 'dx', 'dy', 'moving', 'health', 'attackAt', 'flashUntil', 'kind', 'raid', 'maxHealth', 'windupStart', 'windupUntil', 'lastAttackAt', 'aimX', 'aimY'];
export const roundFields = ['x', 'y', 'endX', 'endY', 'time', 'duration', 'source', 'ownerId', 'commandId'];
export const naturalFields = ['hp', 'flashUntil'];
export const matchFields = ['epoch', 'time', 'phase', 'wave', 'nextWaveAt', 'coreHealth', 'online', 'powerOverride', 'hasCore', 'threatLevel'];

const selectFields = (source, fields) => Object.fromEntries(fields.map(field => [field, source[field]]));
const selectEntities = (source, fields) => Object.fromEntries(
  Object.entries(source).map(([id, entity]) => [id, selectFields(entity, fields)]),
);

// The legacy flat reader remains valid for offline fixtures and old snapshots.
export function readCaveActivity(state,sector){
 const raw=state.caveActivity?.[sector];
 if(!raw)return null;
 const order=JSON.parse(raw.order||'[]'),enemies=order.map(id=>raw.enemies?.[id]).filter(v=>typeof v==='string').map(v=>JSON.parse(v));
 return {enemies,...JSON.parse(raw.events||'{}'),industry:JSON.parse(raw.industry||'{}')};
}
export function readSnapshot(state, playerId) {
  const personal = state.bags?.[playerId];
  const rawCave=JSON.parse(state.cave||'{}'),player=state.players?.[playerId];
  const {levels,...baseCave}=rawCave;
  const surface=typeof state.surface==='string'?JSON.parse(state.surface||'{}'):{};
  const sector=player?.zone==='cave'?player.caveSector??1:1;
  const encoded=sector===1?undefined:state.caveLevels?.[sector];
  // Legacy plain snapshots are still accepted for offline fixtures; the
  // live room protocol requires matching client and server versions.
  const selected=typeof encoded==='string'?JSON.parse(encoded):sector!==1?levels?.[sector]:null;
  const activity=readCaveActivity(state,sector);
  const cave={...baseCave,...surface,...selected,...activity};
  // A connector can see the real adjacent terrain across its aperture. The
  // floor payload is already present in the shared room; expose only that
  // neighbour's static excavation mask to the renderer, not its private bag.
  const caveNeighbors={};
  if(player?.zone==='passage')for(const n of [player.passageDepth-1,player.passageDepth]){
    if(n<1)continue;const encoded=n===1?rawCave:typeof state.caveLevels?.[n]==='string'?JSON.parse(state.caveLevels[n]):levels?.[n];
    if(encoded)caveNeighbors[n]={excavated:encoded.excavated??[],veins:encoded.veins??[]};
  }
  const haul=state.volumeHaul?JSON.parse(state.volumeHaul):null;
  return {
    volumeRift:state.volumeRift?JSON.parse(state.volumeRift):null,
    volumeHaul:haul?{...haul,points:JSON.parse(state.volumeHaulRoute||'[]')}:null,
    version: state.version,
    worldMode:state.worldMode??'legacy',volumeSeed:state.volumeSeed,volumeRevision:state.volumeRevision,volumeActors:Object.fromEntries(Object.entries(state.volumeActors??{}).map(([id,v])=>[id,typeof v==='string'?JSON.parse(v):v])),volumeEnemies:Object.fromEntries(Object.entries(state.volumeEnemies??{}).map(([id,v])=>[id,typeof v==='string'?JSON.parse(v):v])),volumeShots:Object.fromEntries(Object.entries(state.volumeShots??{}).map(([id,v])=>[id,typeof v==='string'?JSON.parse(v):v])),
    ...selectFields(state, matchFields),
    players: selectEntities(state.players, playerFields),
    units: selectEntities(state.units, unitFields),
    enemies: selectEntities(state.enemies, enemyFields),
    rounds: selectEntities(state.rounds, roundFields),
    natural: selectEntities(state.natural, naturalFields),
    reserves: { ...state.reserves },
    cave,caveNeighbors,surfaceTransport:{carriers:Object.values(state.surfaceCarriers??{}).map(v=>typeof v==='string'?JSON.parse(v):v)},research:typeof state.research==='string'?JSON.parse(state.research||'null'):null,
    bag: personal ? selectFields(personal, resourceKeys) : null,
    stock: personal ? selectFields(personal.stock, slots) : null,
  };
}
