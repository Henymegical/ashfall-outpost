import {projectRiftHydrology} from '../simulation/volume-rift-facility.js';
import {projectVolumeHaul} from '../simulation/volume-haul-match.js';
import {projectVolumeEnemy,projectVolumeShot,projectVolumeEcology} from '../simulation/volume-combat.js';
import {isVolumeIndustryHeld} from '../simulation/volume-industry-hold.js';
import {volumeAutoWitnessAmount} from '../simulation/volume-auto-witness.js';
import {projectVolumeActor} from '../simulation/volume-match.js';
import { PROTOCOL_VERSION } from './index.js';
import { naturalResources, propId } from '../simulation/world.js';

// Normalize the seven wire defaults without copying every field of a large
// base. The protocol projection and live Schema synchronizer share this rule.
export function projectedUnitValue(unit,key){
 switch(key){
  case 'volumeGrid':return Boolean(unit.volumeGrid);
  case 'industryHeld':return isVolumeIndustryHeld(unit);
  case 'thermalD':return unit.volumeGrid&&['furnace','cooler'].includes(unit.kind)?Math.round(Number.isFinite(unit.thermalD)?unit.thermalD:-320):0;
  case 'elapsed':return unit.volumeGrid&&['battery','furnace'].includes(unit.kind)?Math.floor(unit.elapsed??0):unit.elapsed;
  case 'inDir':return unit.inDir??unit.dir;
  case 'flashUntil':return unit.flashUntil??0;
  case 'aimAngle':return unit.aimAngle??0;
  case 'filter':return unit.filter??'ore';
  case 'process':return unit.process??'';
  case 'witnessHematite':return volumeAutoWitnessAmount(unit,'hematite');
  case 'witnessGraphite':return volumeAutoWitnessAmount(unit,'resonite');
  case 'witnessIron':return volumeAutoWitnessAmount(unit,'iron');
  default:return unit[key];
 }
}
// Progress for the programme is a display-only projection of the best
// surviving physical cooling circuit, not another stored research flag.
export function projectedResearch(match){
 const research=match.research;if(!research?.volume)return research??null;
 const volume=research.volume;let work=volume.coolingVerified===1?10000:0;
 if(work<10000)for(const u of match.units)if(u.kind==='cooler'&&u.hp>0)work=Math.max(work,Math.min(10000,Math.floor((Number(u.coolingWorkMs)||0)/100)*100));
 return {...research,volume:{...volume,coolingDisplayMs:work}};
}
export function projectMatch(match,{includeUnits=true}={}) {
  const haul=projectVolumeHaul(match);
  const {points:haulPoints=[],...haulState}=haul??{};
  return {
    volumeEcology:JSON.stringify(projectVolumeEcology(match)),
    volumeRift:JSON.stringify(projectRiftHydrology(match.riftHydrology)),volumeHaulRoute:JSON.stringify(haulPoints),volumeHaul:haul?JSON.stringify(haulState):'null',
    version: PROTOCOL_VERSION,
    worldMode:'volume',volumeSeed:match.volumeWorld.seed,volumeRevision:match.volumeRevision??0,volumeActors:match.volumeWorld?Object.fromEntries([...match.players].map(([id,p])=>[id,JSON.stringify(projectVolumeActor(p))])):{},
    volumeEnemies:match.volumeCombat?Object.fromEntries([...match.volumeCombat.enemies].map(([id,e])=>[id,JSON.stringify(projectVolumeEnemy(e))])):{},volumeShots:match.volumeCombat?Object.fromEntries([...match.volumeCombat.shots].map(([id,p])=>[id,JSON.stringify(projectVolumeShot(p))])):{},
    epoch: match.epoch,
    time: match.time,solarClock:Math.floor(match.solarClock/100)*100,
    phase: match.phase,
    wave: match.wave,
    nextWaveAt: match.nextWaveAt,
    coreHealth: match.coreHealth,
    online: match.online,
    powerOverride: Boolean(match.powerOverride),
    hasCore: match.hasCore,
    threatLevel: match.threatLevel??0,
    research:JSON.stringify(projectedResearch(match)),
    raidFocus:JSON.stringify((match.phase==='wave'?match.volumeCombat?.raidFocus:match.volumeCombat?.raidCandidate)??null),
    players: Object.fromEntries([...match.players].map(([id, player]) => [id, {
      ...player,
      miningElapsed: player.mining?.elapsed ?? 0,
      miningKind: player.mining?.target.kind ?? '',miningMaterial:'',suitLevel:player.gear?.suit??0,cutterLevel:player.gear?.cutter??0,
    }])),
    bags: Object.fromEntries([...match.players].map(([id, player]) => [id, { ...player.bag, stock: player.stock }])),
    units: includeUnits?Object.fromEntries([...match.unitsById].map(([id,unit])=>[id,{
      ...unit,industryHeld:projectedUnitValue(unit,'industryHeld'),elapsed:projectedUnitValue(unit,'elapsed'),thermalD:projectedUnitValue(unit,'thermalD'),volumeGrid:projectedUnitValue(unit,'volumeGrid'),inDir:projectedUnitValue(unit,'inDir'),
      flashUntil:projectedUnitValue(unit,'flashUntil'),aimAngle:projectedUnitValue(unit,'aimAngle'),filter:projectedUnitValue(unit,'filter'),process:projectedUnitValue(unit,'process'),
      witnessHematite:projectedUnitValue(unit,'witnessHematite'),witnessGraphite:projectedUnitValue(unit,'witnessGraphite'),witnessIron:projectedUnitValue(unit,'witnessIron'),
    }])):null,
    natural: {...Object.fromEntries([...(match.volumeNaturalOverrides??[])].map(([id,hp])=>[id,{hp,flashUntil:0}])),...Object.fromEntries([...match.natureById].filter(([, prop]) => prop.hp !== (naturalResources[prop.kind]?.hp??prop.hp)).map(([id, prop]) => [id, { hp: prop.hp, flashUntil: prop.flashUntil ?? 0 }]))},
    reserves: {...Object.fromEntries(match.oreCells.map(cell => [propId(cell), cell.reserve]))},
  };
}
