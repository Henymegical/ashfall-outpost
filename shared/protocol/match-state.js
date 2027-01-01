import {projectRiftHydrology} from '../simulation/volume-rift-facility.js';
import {projectVolumeHaul} from '../simulation/volume-haul-match.js';
import {projectVolumeEnemy,projectVolumeShot} from '../simulation/volume-combat.js';
import {projectVolumeActor} from '../simulation/volume-match.js';
import {surfaceOreKey} from '../simulation/surface-geology.js';
import {serializeCaveIndustry} from '../simulation/cave-industry.js';
import {trialSnapshot} from '../simulation/cave-events.js';
import {shaftSite} from '../simulation/cave-sector.js';
import {sampleSite} from '../simulation/expedition.js';
import {GENERATOR_VERSION} from '../simulation/geography.js';
import { PROTOCOL_VERSION } from './index.js';
import { naturalResources, propId } from '../simulation/world.js';

// Normalize the seven wire defaults without copying every field of a large
// base. The protocol projection and live Schema synchronizer share this rule.
export function projectedUnitValue(unit,key){
 switch(key){
  case 'volumeGrid':return Boolean(unit.volumeGrid);
  case 'thermalD':return unit.volumeGrid&&['furnace','cooler'].includes(unit.kind)?Math.round(Number.isFinite(unit.thermalD)?unit.thermalD:-320):0;
  case 'elapsed':return unit.volumeGrid&&['battery','furnace'].includes(unit.kind)?Math.floor(unit.elapsed??0):unit.elapsed;
  case 'inDir':return unit.inDir??unit.dir;
  case 'flashUntil':return unit.flashUntil??0;
  case 'aimAngle':return unit.aimAngle??0;
  case 'filter':return unit.filter??'ore';
  case 'process':return unit.process??'';
  case 'routeTo':return unit.routeTo??'';
  default:return unit[key];
 }
}
export function projectMatch(match,{includeUnits=true}={}) {
  const caves=match.volumeWorld?new Map():match.caves??new Map([[1,match.cave]]);
  const players=[...match.players.values()];
  const level=c=>({sector:c.sector,shaftSite:shaftSite(c.layout),veins:c.veins,excavated:[...(c.layout.dug??[])],excavationTargets:[...new Set(players.filter(p=>p.zone==='cave'&&(p.caveSector??1)===c.sector&&p.mining?.target.excavation).map(p=>p.mining.target.id))],vents:c.vents,roomEventClaims:[...(c.claimedRoomEvents??[])]});
  // Actors move independently. Preserve their complete lossless JSON models
  // (including optional species-specific fields), but patch each creature and
  // each floor's transient combat and industry state separately.
  const activity=c=>({order:JSON.stringify(c.enemies.map(e=>String(e.id))),enemies:Object.fromEntries(c.enemies.map(e=>[String(e.id),JSON.stringify(e)])),events:JSON.stringify({spores:c.spores,shots:c.shots,roomTrial:trialSnapshot(c.roomTrial)}),industry:JSON.stringify(serializeCaveIndustry(c.industry))});
  const haul=match.volumeWorld?projectVolumeHaul(match):null;
  const {points:haulPoints=[],...haulState}=haul??{};
  return {
    volumeRift:JSON.stringify(projectRiftHydrology(match.riftHydrology)),volumeHaulRoute:JSON.stringify(haulPoints),volumeHaul:haul?JSON.stringify(haulState):'null',
    version: PROTOCOL_VERSION,
    worldMode:match.volumeWorld?'volume':'legacy',volumeSeed:match.volumeWorld?.seed,volumeRevision:match.volumeRevision??0,volumeActors:match.volumeWorld?Object.fromEntries([...match.players].map(([id,p])=>[id,JSON.stringify(projectVolumeActor(p))])):{},
    volumeEnemies:match.volumeCombat?Object.fromEntries([...match.volumeCombat.enemies].map(([id,e])=>[id,JSON.stringify(projectVolumeEnemy(e))])):{},volumeShots:match.volumeCombat?Object.fromEntries([...match.volumeCombat.shots].map(([id,p])=>[id,JSON.stringify(projectVolumeShot(p))])):{},
    epoch: match.epoch,
    time: match.time,
    phase: match.phase,
    wave: match.wave,
    nextWaveAt: match.nextWaveAt,
    coreHealth: match.coreHealth,
    online: match.online,
    powerOverride: Boolean(match.powerOverride),
    hasCore: match.hasCore,
    threatLevel: match.threatLevel??0,
    research:JSON.stringify(match.research??null),
    cave: JSON.stringify(match.volumeWorld?{seed:match.terrain.seed,expedition:match.expedition,rocketModules:match.rocketModules??0,scanner:match.scanner}: {
      seed:match.terrain.seed,generator:GENERATOR_VERSION,sector:match.cave.sector, scanner:match.scanner, expedition:match.expedition,expeditionSummary:{depths:[...(match.caves??new Map([[1,match.cave]])).keys()],roomClaims:[...(match.caves??new Map([[1,match.cave]])).values()].reduce((n,c)=>n+(c.claimedRoomEvents?.size??0),0)},rocketModules:match.rocketModules??0,sampleSite:match.expedition?.stage==='open'?null:sampleSite(match.cave.layout), veins:match.cave.veins,
      ...level(match.cave),
    }),
    // Independent schema map entries allow the encoder to patch only a floor
    // that changed instead of repeating all instantiated cave levels.
    caveLevels:Object.fromEntries([...caves].filter(([n])=>n!==1).map(([n,c])=>[n,JSON.stringify(level(c))])),
    caveActivity:Object.fromEntries([...caves].map(([n,c])=>[n,activity(c)])),
    // Surface landmarks and hazards are independent from cave-floor movement.
    // More distant geography no longer inflates every combat or mining patch.
    surfaceCarriers:Object.fromEntries((match.surfaceTransport?.carriers??[]).map(c=>[c.id,JSON.stringify(c)])),
    surface:JSON.stringify({surfaceFinds:match.surfaceFinds??[],surfaceHazards:match.surfaceHazards??[],raidSignal:match.ecology?.raidSignal??'probe',raidKind:match.ecology?.lastRaidKind??'probe',...(match.volumeCombat?{volumeRaidFocus:match.phase==='wave'?match.volumeCombat.raidFocus:match.volumeCombat.raidCandidate}:{} )}),
    players: Object.fromEntries([...match.players].map(([id, player]) => [id, {
      ...player,
      miningElapsed: player.mining?.elapsed ?? 0,
      miningKind: player.mining?.target.kind ?? '',miningMaterial:player.mining?.target.kind==='deposit'?surfaceOreKey(player.mining.target):'',suitLevel:player.gear?.suit??0,cutterLevel:player.gear?.cutter??0,
    }])),
    bags: Object.fromEntries([...match.players].map(([id, player]) => [id, { ...player.bag, stock: player.stock }])),
    units: includeUnits?Object.fromEntries([...match.unitsById].map(([id,unit])=>[id,{
      ...unit,elapsed:projectedUnitValue(unit,'elapsed'),thermalD:projectedUnitValue(unit,'thermalD'),volumeGrid:projectedUnitValue(unit,'volumeGrid'),inDir:projectedUnitValue(unit,'inDir'),
      flashUntil:projectedUnitValue(unit,'flashUntil'),aimAngle:projectedUnitValue(unit,'aimAngle'),filter:projectedUnitValue(unit,'filter'),process:projectedUnitValue(unit,'process'),routeTo:projectedUnitValue(unit,'routeTo'),
    }])):null,
    enemies: Object.fromEntries(match.enemies.map(enemy => [enemy.id, {
      ...enemy,kind:enemy.kind??'',raid:enemy.raid!==false,maxHealth:enemy.maxHealth??3,
      windupStart:enemy.windupStart??0,windupUntil:enemy.windupUntil??0,lastAttackAt:enemy.lastAttackAt??0,aimX:enemy.aimX??0,aimY:enemy.aimY??0,
    }])) ,
    rounds: Object.fromEntries(match.visibleRounds.map(round => [round.id, {
      x: round.origin.x, y: round.origin.y, endX: round.end.x, endY: round.end.y,
      time: round.time, duration: round.duration, source: round.source, ownerId:round.ownerId??'',commandId:round.commandId??0,
    }])),
    natural: {...Object.fromEntries([...(match.volumeNaturalOverrides??[])].map(([id,hp])=>[id,{hp,flashUntil:0}])),...Object.fromEntries(Object.entries(match.remoteWorld?.natural??{}).map(([id,hp])=>[id,{hp,flashUntil:0}])),...Object.fromEntries([...match.natureById].filter(([, prop]) => prop.hp !== (naturalResources[prop.kind]?.hp??prop.hp)).map(([id, prop]) => [id, { hp: prop.hp, flashUntil: prop.flashUntil ?? 0 }]))},
    reserves: {...(match.remoteWorld?.reserves??{}),...Object.fromEntries(match.oreCells.map(cell => [propId(cell), cell.reserve]))},
  };
}
