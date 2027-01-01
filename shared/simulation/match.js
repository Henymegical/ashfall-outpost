import {solarClock} from './volume-star-light.js';
import {applyVolumeIndustryHold} from './volume-industry-hold.js';
import {stepRiftHydrology} from './volume-rift-facility.js';
import {advanceVolumeThermal} from './volume-thermal.js';
import {advanceVolumeHaulMatch} from './volume-haul-match.js';
import {VOLUME_DRILL_MATERIALS,VOLUME_FURNACE_MODES,setAssemblyProcess,VOLUME_STRUCTURAL_OPERATIONS} from './materials.js';
import {stepVolumeCombat} from './volume-combat.js';
import {volumeFootprintsOverlap,volumeDistanceToFootprint,validVolumeFootprint,volumePlacementLevel,VOLUME_GRID_SPAWN,VOLUME_GRID_CELL} from './volume-grid.js';
import {startVolumeUnits} from './volume-surface.js';
import {initializeVolumeMatch,attachVolumeActor,clearVolumeActor,volumeCommand,stepVolumeMatchActor,reconcileVolumeHealth,reconcileVolumeSurface} from './volume-match.js';
import {invalidatePropIndex} from './prop-index.js';
import {volumeMissionYardUnlocked,missionYardAction,volumeMissionReadiness} from './volume-mission-yard.js';
import {volumeSteelUnlocked} from './volume-programme.js';
import {createGear} from './expedition-gear.js';
import {healAtStation,packMedgel,useMedgel,repairVolumeNearest} from './base-services.js';
import {BUILD_RANGE,INTERACT_RANGE} from './actions.js';
import {createStock,outputs,rotateOutput,rotateBody,supply,advanceEnergy,tick,unit} from './factory.js';
import {craft,depositResource,machineResources,withdrawAll,withdrawResource,recoverCargoForDismantle,conveyorResources} from './inventory.js';
import {CORE_HEALTH,createBag} from './world.js';

export const STEP_MS=50,STORAGE_RANGE=INTERACT_RANGE;
const finished=match=>match.phase==='lost'||match.phase==='won';
const storageDistance=(match,player,p)=>volumeDistanceToFootprint(player.volumeActor.position,p,match.volumeWorld.radius);

// Only the physical spherical match exists. Seed context is sufficient;
// do not generate the retired flat terrain, rooms, hazards or objects.
export function createMatch(epoch=0,seed=8237,options={}){
 const key=Number(seed??8237)>>>0;
 const match={terrain:{seed:key},players:new Map(),epoch,nextId:0,time:0,phase:'prepare',wave:0,nextWaveAt:120000,coreHealth:CORE_HEALTH,online:false,powerOverride:false,hasCore:true,threatLevel:0,
  // Temporary wire/UI compatibility fields; no legacy simulation or scenes.
  enemies:[],rounds:[],visibleRounds:[]};
 return initializeVolumeMatch(match,options.raw,{testAccess:options.volumeTestAccess===true});
}
export function addPlayer(match,id){
 const player={...VOLUME_GRID_SPAWN,id,bag:createBag(),stock:createStock(),savedHp:{},facingX:1,facingY:0,moving:false,connected:true,zone:'surface',health:100,gear:createGear(),equipped:true,moveAck:0,aimUntil:0,aimX:1,aimY:0,flashUntil:0};
 match.players.set(id,player);attachVolumeActor(match,player);return player;
}
export function setConnected(player,connected){if(!player)return;player.connected=connected;clearVolumeActor(player);}
function refreshPower(match){match.hasCore=match.units.some(p=>p.kind==='relay'&&p.hp>0);match.online=supply(match.units,match.powerOverride);}
function addBuilding(match,building){
 match.unitsById.set('unit:'+match.epoch+':'+(++match.nextId),building);match.units.push(building);match.props.push(building);invalidatePropIndex(match.props);reconcileVolumeSurface(match,true);refreshPower(match);
}
function removeBuilding(match,building){
 for(const [id,p] of match.unitsById)if(p===building)match.unitsById.delete(id);
 match.units.splice(match.units.indexOf(building),1);const at=match.props.indexOf(building);if(at>=0)match.props.splice(at,1);invalidatePropIndex(match.props);reconcileVolumeSurface(match,true);refreshPower(match);
}
export function removePlayer(match,id){
 const player=match.players.get(id);match.players.delete(id);if(!player?.stock.relay)return;
 const successor=match.players.values().next().value;if(successor){successor.stock.relay=1;return;}
 // Preserve the actual planetary core location if a room is briefly empty.
 const core=match.lastCore??startVolumeUnits(unit).find(p=>p.kind==='relay'),w=match.volumeWorld;
 for(let ring=0;ring<=8;ring++)for(let dx=-ring;dx<=ring;dx++)for(let dy=-ring;dy<=ring;dy++){
  if(Math.max(Math.abs(dx),Math.abs(dy))!==ring)continue;const p={...unit('relay',core.x+dx*VOLUME_GRID_CELL,core.y+dy*VOLUME_GRID_CELL),volumeGrid:true};
  if(validVolumeFootprint(p)&&volumePlacementLevel(w,p)&&!match.props.some(q=>q.kind!=='deposit'&&q.hp!==0&&volumeFootprintsOverlap(p,q))){addBuilding(match,p);return;}
 }
}
function restartMatch(match){
 const profile=match.volumeWorld.profile,next=createMatch(match.epoch+1,match.volumeWorld.seed,{volumeTestAccess:match.volumeTestAccess===true,...(profile?{raw:{volumeWorld:{profile}}}:{})});
 for(const [id,p] of match.players)setConnected(addPlayer(next,id),p.connected);Object.assign(match,next);
}
export function transferCargo(match,player,request){
 const p=match.unitsById.get(request.unitId);if(!p||!machineResources(p).length)return {moved:0,error:'unknown-storage'};
 const range=request.resource==='all'?BUILD_RANGE:STORAGE_RANGE;if(player.zone!=='surface'||storageDistance(match,player,p)>range)return {moved:0,error:'out-of-range'};
 const moved=request.resource==='all'?withdrawAll(p,player.bag):(request.direction==='deposit'?depositResource:withdrawResource)(p,player.bag,request.resource,request.quantity??Infinity);
 return {moved,error:moved?null:'unavailable'};
}
function build(match,player,{kind,x,y,dir,portLane}){
 if(kind==='missionyard'&&match.units.some(p=>p.kind==='missionyard'&&p.hp>0))return 'unavailable';
 if(x%VOLUME_GRID_CELL||y%VOLUME_GRID_CELL)return 'outside-grid';if(!player.stock[kind])return 'no-stock';
 const p={...unit(kind,x,y,dir,portLane),volumeGrid:true};if(kind==='feeder')p.filter='hematite';
 if(match.props.some(q=>q.kind!=='deposit'&&q.hp!==0&&volumeFootprintsOverlap(p,q)))return 'occupied';
 if(kind!=='belt'&&[...match.players.values()].some(q=>q.zone==='surface'&&q.volumeActor&&storageDistance(match,q,p)<9))return 'player-blocking';
 p.hp=player.savedHp[kind]?.pop()??p.hp;player.stock[kind]--;addBuilding(match,p);return null;
}
function interact(match,player,command){
 const p=match.unitsById.get(command.unitId);if(!p)return 'no-target';if(storageDistance(match,player,p)>BUILD_RANGE)return 'out-of-range';
 if(command.type==='power'){p.enabled=!p.enabled;p.industryHeld=false;}
 if(command.type==='rotate'){if(command.body){const w=p.w,h=p.h;rotateBody(p);if(w!==p.w||h!==p.h){invalidatePropIndex(match.props);reconcileVolumeSurface(match,true);}}else{if(!outputs.includes(p.kind))return 'no-output';rotateOutput(p);}}
 if(command.type==='demolish'){if(p.kind==='relay'&&match.phase==='wave')return 'active-wave';if(!recoverCargoForDismantle(p,player.bag))return 'cargo-wont-fit';(player.savedHp[p.kind]??=[]).push(p.hp);player.stock[p.kind]++;if(p.kind==='relay')match.lastCore=p;removeBuilding(match,p);}
 else refreshPower(match);return null;
}
const error=error=>({error});
export function applyCommand(match,player,command){
 if(!command||typeof command.type!=='string')return error('invalid');
 const volumeResult=volumeCommand(match,player,command);if(volumeResult)return volumeResult;
 if(command.type==='restart'){if(!finished(match))return error('match-running');restartMatch(match);return error(null);}
 if(finished(match))return error('match-ended');
 switch(command.type){
  case 'medgel-use':{const r=useMedgel(player,match.time);if(!r.error)reconcileVolumeHealth(match,player);return r;}
  case 'equip':player.equipped=!player.equipped;player.aimUntil=0;return error(null);
  case 'mission-yard':{const p=match.unitsById.get(command.unitId);if(p?.kind!=='missionyard'||!p.hp)return error('no-target');if(storageDistance(match,player,p)>STORAGE_RANGE)return error('out-of-range');if(!volumeMissionYardUnlocked(match.research.volume))return error('research-incomplete');return missionYardAction(p,command.action,p.powered&&!match.powerOverride,volumeMissionReadiness(match,p));}
  case 'assembly-process':{const p=match.unitsById.get(command.unitId);if(p?.kind!=='assembler')return error('no-target');if(storageDistance(match,player,p)>STORAGE_RANGE)return error('out-of-range');if(VOLUME_STRUCTURAL_OPERATIONS.includes(command.process)&&!volumeSteelUnlocked(match.research.volume))return error('research-incomplete');return error(setAssemblyProcess(p,command.process)?null:'unavailable');}
  case 'filter':{const p=match.unitsById.get(command.unitId);if(!p||!['feeder','drill','furnace'].includes(p.kind))return error('no-target');if(storageDistance(match,player,p)>STORAGE_RANGE)return error('out-of-range');
   if(p.kind==='furnace'){if(!VOLUME_FURNACE_MODES.includes(command.resource))return error('unavailable');if(command.resource==='steel'&&!volumeSteelUnlocked(match.research.volume))return error('research-incomplete');if(p.filter!==command.resource){p.filter=command.resource;p.elapsed=0;p.process='';}return error(null);}
   const valid=p.kind==='drill'?command.resource==='auto'||VOLUME_DRILL_MATERIALS.includes(command.resource):command.resource==='auto'||conveyorResources.includes(command.resource);if(!valid)return error('unavailable');
   if(p.kind==='drill'&&p.filter!==command.resource){p.elapsed=0;p.deposit=undefined;}p.filter=command.resource;return error(null);}
  case 'medgel-pack':{const p=match.unitsById.get(command.unitId);return packMedgel(p,player,p?storageDistance(match,player,p):null);}
  case 'heal':{const p=match.unitsById.get(command.unitId),r=healAtStation(p,player,p?storageDistance(match,player,p):null);if(!r.error)reconcileVolumeHealth(match,player);return r;}
  case 'transfer':return transferCargo(match,player,command);
  case 'craft':{if(command.kind==='missionyard'&&(command.quantity!==1||player.stock.missionyard>0||match.units.some(p=>p.kind==='missionyard'&&p.hp>0)))return error('unavailable');const moved=craft(command.kind,command.quantity,player.bag,player.stock,true);return {moved,error:moved?null:'materials'};}
  case 'build':return error(build(match,player,command));
  case 'power':case 'rotate':case 'demolish':return error(interact(match,player,command));
  case 'power-override':if(typeof command.enabled!=='boolean')return error('invalid-power-mode');match.powerOverride=command.enabled;refreshPower(match);return error(null);
  case 'industry-hold':{const r=applyVolumeIndustryHold(match,player,command.hold);if(!r.error)refreshPower(match);return r;}
  case 'power-all':{const enabled=!match.units.every(p=>p.enabled);for(const p of match.units){p.enabled=enabled;p.industryHeld=false;}refreshPower(match);return error(null);}
  case 'repair':{const r=repairVolumeNearest(match,player);return error(r==='repaired'?null:r);}
  default:return error('wrong-zone');
 }
}
export function stepMatch(match,dt=STEP_MS){
 if(finished(match))return;match.time+=dt;match.solarClock=solarClock(match.solarClock+dt);
 if(match.riftHydrology)stepRiftHydrology(match.riftHydrology,dt);
 for(const p of match.players.values())stepVolumeMatchActor(match,p,dt);
 reconcileVolumeSurface(match);
 if(match.units.some(u=>u.kind==='battery'))match.online=advanceEnergy(match.units,dt,match.powerOverride,match.research);
 advanceVolumeHaulMatch(match,dt);advanceVolumeThermal(match.volumeWorld,match.units,dt,{programme:match.research.volume,powerOverride:match.powerOverride});
 if(match.hasCore||match.powerOverride)tick(match.units,dt,match.oreCells,match);
 if(!match.hasCore)match.nextWaveAt+=dt;
 stepVolumeCombat(match,dt,p=>removeBuilding(match,p));
 for(const p of match.players.values())reconcileVolumeHealth(match,p);
}
