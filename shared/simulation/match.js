import {stepRiftHydrology} from './volume-rift-facility.js';
import {advanceVolumeThermal} from './volume-thermal.js';
import {advanceVolumeHaulMatch} from './volume-haul-match.js';
import {VOLUME_DRILL_MATERIALS} from './materials.js';
import {stepVolumeCombat} from './volume-combat.js';
import {volumeFootprintsOverlap,volumeDistanceToFootprint} from './volume-grid.js';
import {initializeVolumeMatch,attachVolumeActor,clearVolumeActor,volumeCommand,stepVolumeMatchActor,reconcileVolumeHealth,reconcileVolumeSurface} from './volume-match.js';
import {DOCK_STAGE,dockMaterials,createSurfaceTransport,configureDockRoute,stepSurfaceTransport,recoverSurfaceCargo} from './surface-transport.js';
import {surfaceRawMaterials} from './surface-geology.js';
import {createGroundResearch} from './ground-research.js';
import {createRemoteWorld,reconcileRemoteWorld,recordRemoteProp,activeRemoteHazards} from './remote-world.js';
import {registerPropIndex,invalidatePropIndex,somePropNear} from './prop-index.js';
import {placeCaveCable,removeCaveCable,deployCaveProbe,takeCaveProbe,upgradeCaveProbe,upgradeCaveProbeFollow,takeCaveCarrier} from './cave-industry.js';
import {freightStation} from './freight.js';
import {walkWorld,worldFrame} from './world-walk.js';
import {loadFreight,upgradeFreight} from './freight.js';
import {setAssemblyProcess,VOLUME_STRUCTURAL_OPERATIONS} from './materials.js';
import {volumeMissionYardUnlocked,missionYardAction,volumeMissionReadiness} from './volume-mission-yard.js';
import {volumeSteelUnlocked} from './volume-programme.js';
import {surfaceHazardSites,surfaceHazardHit} from './surface-hazards.js';
import {createGear,upgradeGear,gearDamage,gearMiningTime} from './expedition-gear.js';
import {claimRoomEvent} from './cave-events.js';
import {fieldFinds,collectFieldFind} from './frontier-find.js';
import {healAtStation,assembleRocketModule,packMedgel,useMedgel,repairVolumeNearest} from './base-services.js';
import {caveOf,sectorOf} from './cave-sector.js';
import {makeExpedition,makeExploration,claimSample,finishSampleTrip,installSample,sampleSite} from './expedition.js';
import {createSurfaceEcology,advanceSurfaceEcology,reconcileSurfaceFauna,createRaid,isRaidEnemy,stepSurfaceEnemy,surfaceNoise,surfaceProfile,surfaceLoot} from './surface-ecology.js';
import {canUpgradeScanner} from './actions.js';
import {
  BUILD_RANGE, INTERACT_RANGE, damageNaturalResource, mineOre, MINE_DURATION,
  placementError, repairNearest, selectMiningTarget,
} from './actions.js';
import {
  advanceRounds, carbine, createWave, damageBuilding, damageCreature, damagePlayer, fireCarbine,
  fireTurret, FIRST_WAVE_DELAY, NEXT_WAVE_DELAY, stepEnemy, turretTarget,
} from './combat.js';
import { canMoveInFacility, FACILITY } from './facility.js';
import { createCave, enterCave, ensureCave, startCaveMining, stepCaveMining, caveFire, stepCave } from './cave.js';
import { createStartingUnits, createStock, drillOre, outputs, rotateOutput, rotateBody, supply, advanceEnergy, tick, unit } from './factory.js';
import { craft, depositResource, machineResources, withdrawAll, withdrawResource, recoverCargoForDismantle, conveyorResources } from './inventory.js';
import {caveDirection} from './cave-relief.js';
import { project, unproject } from './projection.js';
import { createTerrain,withTerrain,activeTerrain,CAVE_MOUTH,projectSurface,surfaceDirection } from './terrain.js';
import {
  canStand, CELL, CORE_HEALTH, createBag, createProps, distanceToProp, moveActor, naturalResources,
  propId, RADIUS, SPAWN,
} from './world.js';

export const STEP_MS = 50;
export const STORAGE_RANGE = INTERACT_RANGE;
const spawnOffsets = [[0, 0], [-24, 0], [24, 0], [0, -24]];
const stopped = () => ({ x: 0, y: 0 });
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const finished = match => match.phase === 'won' || match.phase === 'lost';

export function createMatch(epoch=0,seed=null,options={}){
  return withTerrain(createTerrain(seed,options.volume?{extended:false,remote:false}:{}),()=>{const match=initialize(epoch);return options.volume?initializeVolumeMatch(match,options.raw,{testAccess:options.volumeTestAccess===true}):match;});
}
function initialize(epoch){
  const props = createProps();
  props.push({...CAVE_MOUTH});registerPropIndex(props);
  const units = createStartingUnits().filter(building => ['relay','crate'].includes(building.kind));
  const cave=createCave(),surfaceFinds=fieldFinds(activeTerrain,props),baseSurfaceHazards=surfaceHazardSites(activeTerrain,props,surfaceFinds);
  return {
    terrain:activeTerrain,remoteWorld:createRemoteWorld(activeTerrain),props: registerPropIndex([...props, ...units]), units,
    unitsById: new Map(units.map(building => [propId(building), building])),
    natureById: new Map(props.filter(prop => naturalResources[prop.kind]).map(prop => [propId(prop), prop])),
    oreCells: props.filter(prop => prop.kind === 'deposit'),
    players: new Map(), enemies: [], rounds: [], visibleRounds: [], cave,caves:new Map([[1,cave]]), expedition:activeTerrain.seed===null?makeExpedition():makeExploration(),rocketModules:0,research:activeTerrain.seed===null?null:createGroundResearch(),surfaceTransport:createSurfaceTransport(),
    surfaceFinds,surfaceHazards:baseSurfaceHazards,baseSurfaceHazards,ecology:createSurfaceEcology(activeTerrain),threatLevel:0,epoch, nextId: 0, time: 0, phase: 'prepare', wave: 0, nextWaveAt: FIRST_WAVE_DELAY, scanner:0,
    coreHealth: CORE_HEALTH, online: supply(units), powerOverride:false, hasCore: true,
  };
}

export function addPlayer(match, id) {
  const occupied = [...match.players.values()].filter(player => player.zone === 'surface');
  const spawn = spawnOffsets.map(([x, y]) => ({ x: SPAWN.x + x, y: SPAWN.y + y }))
    .find(point => canStand(point.x, point.y, match.props) &&
      occupied.every(player => distance(point, player) >= RADIUS * 2));
  const player = {
    ...(spawn ?? SPAWN), id, bag: createBag(), stock: createStock(), savedHp: {}, input: stopped(),
    moveQueue:[], moveAck:0, lastMoveSeq:0, sequencedMovement:false,
    facingX: 1, facingY: 0, moving: false, connected: true, zone: 'surface', caveSector:1,passageDepth:0,passageSide:'',portalCooldown:0, health: 100,gear:createGear(),hazardHits:new Map(),
    equipped: true, aimUntil: 0, aimX: 1, aimY: 0, flashUntil: 0, mining: null, mineHeld: false, mineResume:false, mineAimed:null,
  };
  match.players.set(id, player);
  if(match.volumeWorld)attachVolumeActor(match,player);
  return player;
}

function clearMovement(player){
  player.walkOrigin=null;
  player.input=stopped();
  player.moveQueue.length=0;
  player.moveAck=player.lastMoveSeq;
}

export function setConnected(player, connected) {
  player.connected = connected;
  clearVolumeActor(player);
  clearMovement(player);
  player.moving = false;
  player.mining = null;
  player.mineHeld = false;
  player.mineResume=false;player.mineAimed=null;
}

function refreshPower(match) {
  match.hasCore = match.units.some(building => building.kind === 'relay');
  match.online = supply(match.units,match.powerOverride);
}

function addBuilding(match, building) {
  match.unitsById.set(`unit:${match.epoch}:${++match.nextId}`, building);
  match.units.push(building);
  match.props.push(building);invalidatePropIndex(match.props);
  if(match.volumeWorld)reconcileVolumeSurface(match,true);
  refreshPower(match);
}

function removeBuilding(match, building) {
  for (const [id, entry] of match.unitsById) {
    if (entry === building) match.unitsById.delete(id);
  }
  match.units.splice(match.units.indexOf(building), 1);
  match.props.splice(match.props.indexOf(building), 1);invalidatePropIndex(match.props);
  if(match.volumeWorld)reconcileVolumeSurface(match,true);
  refreshPower(match);
}

export function removePlayer(match, id) {
  const player = match.players.get(id);
  match.players.delete(id);
  finishSampleTrip(match.expedition,id,false);
  if (!player?.stock.relay) return;
  const successor = match.players.values().next().value;
  if (successor) {
    successor.stock.relay = 1;
    return;
  }
  // An empty room is normally disposed. Restore the core for a pending join.
  const core = match.lastCore ?? createStartingUnits().find(building => building.kind === 'relay');
  const cellIsFree = (x, y) => !somePropNear(match.props,x,y,x+core.w,y+core.h,p => p.kind !== 'deposit' &&
    x < p.x + p.w && x + core.w > p.x && y < p.y + p.h && y + core.h > p.y);
  for (let y = core.y; y >= 0; y -= CELL) {
    if (!cellIsFree(core.x, y)) continue;
    addBuilding(match, unit('relay', core.x, y));
    break;
  }
}

function restartMatch(match) {
  const next = createMatch(match.epoch + 1,match.terrain.seed,{volume:!!match.volumeWorld,volumeTestAccess:match.volumeTestAccess===true});
  for (const [id, player] of match.players) setConnected(addPlayer(next, id), player.connected);
  Object.assign(match, next);
}

const storageDistance=(match,player,p)=>match.volumeWorld&&player.volumeActor&&p.volumeGrid?volumeDistanceToFootprint(player.volumeActor.position,p,match.volumeWorld.radius):distanceToProp(player,p);
export function transferCargo(match, player, request) {
  const building = match.unitsById.get(request.unitId);
  if (!building || !machineResources(building).length) return { moved: 0, error: 'unknown-storage' };
  const maxRange = request.resource === 'all' ? BUILD_RANGE : STORAGE_RANGE;
  if (player.zone !== 'surface' || storageDistance(match,player,building) > maxRange) return { moved: 0, error: 'out-of-range' };
  if (request.resource === 'all') {
    const moved = withdrawAll(building, player.bag);
    return { moved, error: moved ? null : 'unavailable' };
  }
  const transfer = request.direction === 'deposit' ? depositResource : withdrawResource;
  const moved = transfer(building, player.bag, request.resource, request.quantity ?? Infinity);
  return { moved, error: moved ? null : 'unavailable' };
}

function build(match, player, command) {
  const { kind, x, y, dir, portLane } = command;
  if(['cooler','missionyard'].includes(kind)&&!match.volumeWorld)return 'unavailable';
  if(kind==='missionyard'&&match.units.some(p=>p.kind==='missionyard'&&p.hp>0))return 'unavailable';
  if (x % CELL || y % CELL) return 'outside-grid';
  if(kind==='dock'&&match.rocketModules<DOCK_STAGE)return 'research-incomplete';
  if (!player.stock[kind]) return 'no-stock';
  const building = unit(kind, x, y, dir, portLane);
  if(match.volumeWorld){building.volumeGrid=true;if(kind==='feeder')building.filter='hematite';}
  const error = match.volumeWorld?
    (match.props.some(p=>p.kind!=='deposit'&&p.hp!==0&&volumeFootprintsOverlap(building,p))?'occupied':
      kind!=='belt'&&volumeDistanceToFootprint(player.volumeActor.position,building,match.volumeWorld.radius)<9?'player-blocking':''):
    placementError({ x, y }, building, player, match.props, match.oreCells);
  if (error) return error;
  if (kind !== 'belt' && [...match.players.values()].some(other => other !== player &&
    other.zone === 'surface' && (match.volumeWorld?volumeDistanceToFootprint(other.volumeActor.position,building,match.volumeWorld.radius)<9:!canStand(other.x, other.y, [building])))) return 'player-blocking';
  building.hp = player.savedHp[kind]?.pop() ?? building.hp;
  player.stock[kind]--;
  addBuilding(match, building);
  return null;
}

function interact(match, player, command) {
  const building = match.unitsById.get(command.unitId);
  if (!building) return 'no-target';
  if ((match.volumeWorld?volumeDistanceToFootprint(player.volumeActor.position,building,match.volumeWorld.radius):distanceToProp(player, building)) > BUILD_RANGE) return 'out-of-range';
  if (command.type === 'power') building.enabled = !building.enabled;
  if (command.type === 'rotate') {
    if(match.volumeWorld&&command.body){const w=building.w,h=building.h;rotateBody(building);if(w!==building.w||h!==building.h){invalidatePropIndex(match.props);reconcileVolumeSurface(match,true);}}
    else{if (!outputs.includes(building.kind)) return 'no-output';rotateOutput(building);}
  }
  if (command.type === 'demolish') {
    if (building.kind === 'relay' && match.phase === 'wave') return 'active-wave';
    if(!recoverCargoForDismantle(building,player.bag))return 'cargo-wont-fit';
    (player.savedHp[building.kind] ??= []).push(building.hp);
    player.stock[building.kind]++;
    if (building.kind === 'relay') match.lastCore = building;
    removeBuilding(match, building);
  } else refreshPower(match);
  return null;
}

function startWave(match) {
  if (!match.hasCore || match.phase !== 'prepare') return 'wave-unavailable';
  if(match.ecology){
    const players=[...match.players.values()].filter(p=>p.connected&&p.zone==='surface');
    const raid=createRaid(match.ecology,{units:match.units,props:match.props,enemies:match.enemies,players,wave:match.wave,manual:true});
    if(!raid.length)return 'wave-unavailable';
    match.enemies.push(...raid);match.wave++;match.phase='wave';return null;
  }
  match.phase = 'wave';
  match.enemies = createWave(++match.wave).map(enemy => ({
    ...enemy, id: `enemy:${++match.nextId}`, dx: -1, dy: 0, moving: false,
  }));
  return null;
}

function surfaceMiningAim(match,id){
 if(typeof id==='string'&&id.startsWith('deposit:'))return match.oreCells.find(p=>propId(p)===id)??false;
 const natural=match.natureById.get(id);return natural?.hp>0?natural:null;
}
function startMining(match, player, aimed = null, continuing = null) {
  if(aimed===false)return 'no-resource';
  const target = selectMiningTarget(player, match.props, match.oreCells, match.units, aimed, continuing);
  if (!target) return 'no-resource';
  player.mining = { elapsed: 0, target };
  const from=projectSurface(player.x,player.y),to=projectSurface(target.x+target.w/2,target.y+target.h/2);
  const direction={x:to.x-from.x,y:to.y-from.y};
  const length = Math.hypot(direction.x, direction.y) || 1;
  player.facingX = direction.x / length;
  player.facingY = direction.y / length;
  return null;
}

function damageNature(match, target, bag) {
  if (!match.props.includes(target)) return;
  target.flashUntil = match.time + 120;
  if (damageNaturalResource(target, bag)){match.props.splice(match.props.indexOf(target), 1);invalidatePropIndex(match.props);}recordRemoteProp(match.remoteWorld,target);
}

function updateMining(match, player, dt) {
  if(player.moving){player.mining=null;player.mineResume=player.mineHeld;return;}
  // Moving cancels the cycle, but a physically held F resumes once the
  // player stops. Release/cancel clears the intent; no automatic retarget
  // after exhausting a stationary vein or ore cell.
  if(!player.mining&&player.mineHeld&&player.mineResume){
    player.mineResume=false;
    const aimed=surfaceMiningAim(match,player.mineAimed);
    startMining(match,player,aimed);
  }
  const mining = player.mining;
  if (!mining) return;
  mining.elapsed += dt;
  if (mining.elapsed < gearMiningTime(player.gear,MINE_DURATION)) return;
  const { target } = mining;
  if (selectMiningTarget(player, match.props, match.oreCells, match.units, null, target)) {
    if (target.kind === 'deposit') mineOre(target, player.bag);
    else damageNature(match, target, player.bag);
    surfaceNoise(match.ecology,.7);
  }
  player.mining = null;
  if (player.mineHeld) startMining(match, player, null, target);
}

function addRound(match, round, bag) {
  const shot = { ...round, id: `round:${++match.nextId}`, bag };
  match.rounds.push(shot);
  match.visibleRounds.push(shot);
}

function fire(match, player, command) {
  if (!player.equipped) return 'weapon-stowed';
  if (match.time < player.aimUntil) return 'cooldown';
  player.mining = null;
  player.mineHeld = false;player.mineResume=false;player.mineAimed=null;
  const targets = [...match.enemies, ...match.props.filter(prop => naturalResources[prop.kind])];
  const { round, facing } = fireCarbine(player, command, targets, carbine, match.time);
  player.aimUntil = match.time + carbine.cooldown;
  player.aimX = facing.x;
  player.aimY = facing.y;
  if (!player.moving) {
    player.facingX = facing.x;
    player.facingY = facing.y;
  }
  addRound(match, {...round,ownerId:player.id,commandId:command.id??0}, player.bag);
  surfaceNoise(match.ecology,.4);
  return null;
}

function changeZone(player) {
  const inside = player.zone === 'facility';
  if (distance(player, inside ? FACILITY.door : FACILITY.entrance) >= (inside ? 100 : 70)) return 'out-of-range';
  Object.assign(player, inside ? FACILITY.surfaceReturn : FACILITY.start, {
    zone: inside ? 'surface' : 'facility', input: stopped(), moving: false, mining: null, mineHeld: false,mineResume:false,mineAimed:null,
  });
  return null;
}

const scopedNavigation=command=>['cave-door','sample-claim','field-collect','room-event','mine','freight-load','cave-cable-place','cave-cable-remove','cave-probe-deploy','cave-probe-take','cave-probe-remove','cave-probe-auto','cave-probe-follow','cave-carrier-take'].includes(command.type)&&command.afterMoveSeq!==undefined;
const navigationOrigin=(match,player,command)=>command.zone===player.zone&&command.epoch===match.epoch&&command.caveSector===sectorOf(player);
// An interaction initiated at the predicted position waits for the already
// received movement packets. Never trust a client position or a future seq.
export function navigationPending(match,player,command){
  return scopedNavigation(command)&&navigationOrigin(match,player,command)&&command.afterMoveSeq>player.moveAck&&command.afterMoveSeq<=player.lastMoveSeq;
}
export function syncRemoteSurface(match,extra=[]){
 const world=match.remoteWorld;if(!world||!match.terrain.remoteDeposits?.length)return;
 const points=[...match.players.values()].filter(p=>p.connected&&p.zone==='surface').concat(match.units,match.enemies,extra);
 const {added,removed,changed}=reconcileRemoteWorld(world,points);if(!changed)return;
 if(removed.length){
  const gone=new Set(removed);match.props=registerPropIndex(match.props.filter(p=>!gone.has(p)));match.oreCells=match.oreCells.filter(p=>!gone.has(p));
  for(const p of removed)if(naturalResources[p.kind]&&match.natureById.get(propId(p))===p)match.natureById.delete(propId(p));
 }
 for(const p of added){
  if(p.kind==='deposit'){match.props.push(p);match.oreCells.push(p);}
  else{match.natureById.set(propId(p),p);if(p.hp>0)match.props.push(p);}
 }
 invalidatePropIndex(match.props);match.surfaceHazards=[...(match.baseSurfaceHazards??[]),...activeRemoteHazards(world)];
}
export function applyCommand(match,player,command){
  return withTerrain(match.terrain,()=>{if(match.volumeWorld){const result=volumeCommand(match,player,command);if(result)return result;}else if(command.type.startsWith('volume-'))return {error:'wrong-zone'};if(player.zone==='surface'&&['build','mine','fire','repair','field-collect'].includes(command.type))syncRemoteSurface(match,[player]);return apply(match,player,command);});
}
function apply(match,player,command){
  if(match.terrain.seed!==null&&command.type==='door')return {error:'wrong-zone'};
  if (command.type === 'restart') {
    if (!finished(match)) return { error: 'match-running' };
    restartMatch(match);
    return { error: null };
  }
  if (finished(match)) return { error: 'match-ended' };
  if(scopedNavigation(command)){
    if(!navigationOrigin(match,player,command))return {error:'wrong-zone'};
    if(command.afterMoveSeq>player.moveAck)return {error:'out-of-range'};
  }
  if (command.type === 'move') {
    // A sequenced input represents exactly one fixed simulation step. Never
    // trust a client position, elapsed time, or extra movement within a tick.
    if(command.seq!==undefined){
      if(command.seq<=player.lastMoveSeq)return {error:null};
      player.sequencedMovement=true;
      player.lastMoveSeq=command.seq;
      const depthMatches=(zone,depth)=>zone!=='cave'&&zone!=='passage'||(command.caveSector??1)===depth;
      const same=command.zone===player.zone&&depthMatches(player.zone,player.zone==='passage'?player.passageDepth:sectorOf(player));
      const prior=player.walkOrigin;
      // The command is velocity only. Accept delayed input from the sheet
      // just crossed, never coordinates, a target depth or stale epochs.
      const adjacent=prior&&match.time<=prior.until&&command.zone===prior.zone&&
        depthMatches(prior.zone,prior.depth);
      if(command.epoch!==match.epoch||(!same&&!adjacent)){
        clearMovement(player);return {error:'wrong-zone'};
      }
      if(player.moveQueue.length>=12){
        const discarded=player.moveQueue.shift();player.moveAck=discarded.seq;
      }
      player.moveQueue.push({seq:command.seq,segments:command.segments??[{x:command.x,y:command.y,ms:STEP_MS}]});
    }else if(!player.sequencedMovement)player.input={x:command.x,y:command.y};
    return { error: null };
  }
  if(command.type==='door'||command.type==='cave-door'){
    const error=command.type==='door'?changeZone(player):enterCave(match,player);
    if(!error)clearMovement(player);
    return {error};
  }
  if(command.type==='medgel-use'){const result=useMedgel(player,match.time);if(!result.error&&match.volumeWorld)reconcileVolumeHealth(match,player);return result;}
  if (player.zone === 'cave') {
    switch(command.type) {
      case 'cave-cable-place': {const c=caveOf(match,player);return placeCaveCable(freightStation(match.units),c.layout,c.industry,c.veins,player);}
      case 'cave-cable-remove': {const c=caveOf(match,player);return removeCaveCable(c.layout,c.industry,player);}
      case 'cave-probe-deploy': {const c=caveOf(match,player);return deployCaveProbe(freightStation(match.units),c.layout,c.industry,c.veins,player,command.targetId);}
      case 'cave-probe-auto': {const c=caveOf(match,player);return upgradeCaveProbe(freightStation(match.units),c.layout,c.industry,player,command.targetId);}
      case 'cave-probe-follow': {const c=caveOf(match,player);return upgradeCaveProbeFollow(freightStation(match.units),c.layout,c.industry,player,command.targetId,match.rocketModules);}
      case 'cave-carrier-take': {const c=caveOf(match,player);return takeCaveCarrier(c.industry,player,command.targetId);}
      case 'cave-probe-take': case 'cave-probe-remove': {const c=caveOf(match,player);return takeCaveProbe(c.layout,c.industry,player,command.targetId,command.type==='cave-probe-remove');}
      case 'freight-load': return loadFreight(match.unitsById.get(command.unitId),player,caveOf(match,player).layout,command.resource,command.quantity);
      case 'room-event': {const c=caveOf(match,player);return claimRoomEvent(c.layout,c.claimedRoomEvents??=new Set(),c.enemies,player,command.targetId,c.roomTrial,c.veins);}
      case 'sample-claim': return {error:sectorOf(player)===1?claimSample(match.expedition,player,sampleSite(match.cave.layout)):'wrong-zone'};
      case 'mine': return { error:player.mining ? null : startCaveMining(match,player,command.targetId??null) };
      case 'mine-cancel': player.mining=null; return {error:null};
      case 'mine-stop': return {error:null};
      case 'fire': return {error:caveFire(match,player,command)};
      case 'equip': player.equipped=!player.equipped; return {error:null};
      default: return {error:'wrong-zone'};
    }
  }
  if(player.zone==='passage')return {error:'wrong-zone'};
  if (player.zone === 'facility') {
    if (command.type !== 'facility-reset') return { error: 'wrong-zone' };
    Object.assign(player, FACILITY.start, { input: stopped() });
    clearMovement(player);
    return { error: null };
  }
  switch (command.type) {
    case 'gear-upgrade': return upgradeGear(match.unitsById.get(command.unitId),player,command.kind,match.expedition);
    case 'freight-upgrade': return upgradeFreight(match.unitsById.get(command.unitId),player);
    case 'mission-yard':{const p=match.unitsById.get(command.unitId);if(!match.volumeWorld||p?.kind!=='missionyard'||!p.hp)return {error:'no-target'};if(storageDistance(match,player,p)>STORAGE_RANGE)return {error:'out-of-range'};if(!volumeMissionYardUnlocked(match.research.volume))return {error:'research-incomplete'};return missionYardAction(p,command.action,p.powered&&!match.powerOverride,volumeMissionReadiness(match,p));}
    case 'assembly-process': {const station=match.unitsById.get(command.unitId);if(station?.kind!=='assembler')return {error:'no-target'};if(storageDistance(match,player,station)>STORAGE_RANGE)return {error:'out-of-range'};if(station.volumeGrid&&VOLUME_STRUCTURAL_OPERATIONS.includes(command.process)&&!volumeSteelUnlocked(match.research.volume))return {error:'research-incomplete'};return {error:setAssemblyProcess(station,command.process)?null:'unavailable'};}
    case 'filter': {const station=match.unitsById.get(command.unitId);if(!station||!['feeder','drill','dock','furnace'].includes(station.kind)||station.kind==='furnace'&&!station.volumeGrid)return {error:'no-target'};if(storageDistance(match,player,station)>STORAGE_RANGE)return {error:'out-of-range'};if(station.kind==='furnace'){if(!['auto','steel'].includes(command.resource))return {error:'unavailable'};if(command.resource==='steel'&&!volumeSteelUnlocked(match.research.volume))return {error:'research-incomplete'};if(station.filter!==command.resource){station.filter=command.resource;station.elapsed=0;station.process='';}return {error:null};}const valid=station.kind==='drill'?command.resource==='auto'||(station.volumeGrid?VOLUME_DRILL_MATERIALS:surfaceRawMaterials).includes(command.resource):station.kind==='dock'?dockMaterials.includes(command.resource):(station.kind==='feeder'&&station.volumeGrid&&command.resource==='auto')||conveyorResources.includes(command.resource);if(!valid)return {error:'unavailable'};if(station.filter!==command.resource&&station.kind==='drill'){station.elapsed=0;station.deposit=undefined;}station.filter=command.resource;return {error:null};}
    case 'dock-route': {const station=match.unitsById.get(command.unitId);if(!station||station.kind!=='dock')return {error:'no-target'};if(storageDistance(match,player,station)>STORAGE_RANGE)return {error:'out-of-range'};return configureDockRoute(match.units,station,command.targetId,match.rocketModules);}
    case 'dock-recover': return recoverSurfaceCargo(match.surfaceTransport,player,command.targetId);
    case 'field-collect': return collectFieldFind(match.surfaceFinds,player,command.targetId);
    case 'medgel-pack': {const station=match.unitsById.get(command.unitId);return packMedgel(station,player,match.volumeWorld&&station?storageDistance(match,player,station):null);}
    case 'heal': {const station=match.unitsById.get(command.unitId);const result=healAtStation(station,player,match.volumeWorld&&station?storageDistance(match,player,station):null);if(!result.error&&match.volumeWorld)reconcileVolumeHealth(match,player);return result;}
    case 'rocket-module': {
      if(!canUpgradeScanner(player,match.units))return {error:'out-of-range'};
      const result=assembleRocketModule(match.rocketModules,match.expedition,player.bag,match.research?{research:match.research,units:match.units}:null);if(!result.error)match.rocketModules+=result.moved;return result;
    }
    case 'transfer': return transferCargo(match, player, command);
    case 'craft': {
      if(command.kind==='missionyard'&&(!match.volumeWorld||command.quantity!==1||player.stock.missionyard>0||match.units.some(p=>p.kind==='missionyard'&&p.hp>0)))return {error:'unavailable'};
      const moved = craft(command.kind, command.quantity, player.bag, player.stock,Boolean(match.volumeWorld));
      return { moved, error: moved ? null : 'materials' };
    }
    case 'build': return { error: build(match, player, command) };
    case 'power':
    case 'rotate':
    case 'demolish': return { error: interact(match, player, command) };
    case 'power-override': {
      if(typeof command.enabled!=='boolean')return {error:'invalid-power-mode'};
      match.powerOverride=command.enabled;refreshPower(match);return {error:null};
    }
    case 'power-all': {
      const enabled = !match.units.every(building => building.enabled);
      for (const building of match.units) building.enabled = enabled;
      refreshPower(match);
      return { error: null };
    }
    case 'scanner': {
      if(!canUpgradeScanner(player,match.units))return {error:'out-of-range'};
      if(installSample(match.expedition))return {error:null};
      if(match.scanner>=3)return {error:'full'};
      if(player.bag.crystal<4 || player.bag.metal<2)return {error:'materials'};
      player.bag.crystal-=4;
      player.bag.metal-=2;
      match.scanner++;
      return {error:null};
    }
    case 'repair': {
      const result = match.volumeWorld?repairVolumeNearest(match,player):repairNearest(player, match.units, player.bag, match);
      return { error: result === 'repaired' ? null : result };
    }
    case 'mine': {
      player.mineHeld = true;player.mineResume=false;player.mineAimed=command.targetId;
      const aimed=surfaceMiningAim(match,command.targetId);
      return { error: player.mining ? null : startMining(match,player,aimed) };
    }
    case 'mine-cancel':
      player.mining = null;
      player.mineHeld = false;player.mineResume=false;player.mineAimed=null;
      return { error: null };
    case 'mine-stop':
      player.mineHeld = false;player.mineResume=false;player.mineAimed=null;
      return { error: null };
    case 'equip':
      player.equipped = !player.equipped;
      player.aimUntil = 0;
      return { error: null };
    case 'fire': return { error: fire(match, player, command) };
    case 'start-wave': return { error: startWave(match) };
    default: return { error: 'wrong-zone' };
  }
}

function finish(match, phase) {
  match.phase = phase;
  match.enemies = [];
  match.rounds = [];
  match.visibleRounds = [];
  for (const player of match.players.values()) {
    clearMovement(player);
    player.moving = false;
    player.mining = null;
    player.mineHeld = false;player.mineResume=false;player.mineAimed=null;
  }
}

function updateCombat(match, dt) {
  advanceRounds(match.rounds, match.time, (target, time, round) => {
    if (match.enemies.includes(target)) {
      if (damageCreature(target, time)) {
        match.enemies.splice(match.enemies.indexOf(target), 1);
        if(round.bag)for(const [key,n] of Object.entries(surfaceLoot(target)))round.bag[key]=(round.bag[key]??0)+n;
      }
    } else if (round.bag) damageNature(match, target, round.bag);
  });
  const targets = [...match.players.values()].filter(player => player.connected && player.zone === 'surface');
  for (const enemy of match.enemies) {
    const player = targets.reduce((nearest, candidate) =>
      !nearest || distance(enemy, candidate) < distance(enemy, nearest) ? candidate : nearest, null);
    const { dx, dy, moving, attack } = (enemy.kind?stepSurfaceEnemy:stepEnemy)(enemy, player, match.units, match.props, match.time, dt,match.enemies);
    Object.assign(enemy, { dx, dy, moving });
    if (attack?.player) {
      const { health, respawn } = damagePlayer(player.health,gearDamage(player.gear,attack.damage??10));
      player.health = health;
      player.flashUntil = match.time + 200;
      if (respawn) {Object.assign(player,respawn,{mining:null,mineHeld:false,mineResume:false,mineAimed:null});clearMovement(player);}
    } else if (attack?.building) {
      const result = damageBuilding(attack.building, match, match.time,attack.damage??10);
      if (result === 'lost') return finish(match, 'lost');
      if (result === 'destroyed') removeBuilding(match, attack.building);
    }
  }
  for (const building of match.units) {
    if (!building.powered || building.kind !== 'turret') continue;
    const target = turretTarget(building, match.enemies);
    if (!target) continue;
    const { angle, round } = fireTurret(building, target, match.time);
    building.aimAngle = angle;
    if (round) addRound(match, round);
  }
  if (match.phase === 'wave' && !match.enemies.some(isRaidEnemy)) {
    match.phase='prepare';
    if(!match.ecology)match.nextWaveAt=match.time+NEXT_WAVE_DELAY;
  }
}

export function stepMatch(match,dt=STEP_MS){
  return withTerrain(match.terrain,()=>advance(match,dt));
}
function advance(match,dt){
  if (finished(match)) return;
  match.time += dt;syncRemoteSurface(match);if(match.riftHydrology)stepRiftHydrology(match.riftHydrology,dt);
  const zones=new Map();
  for (const player of match.players.values()) {
    if(match.volumeWorld){stepVolumeMatchActor(match,player,dt);continue;}
    zones.set(player,player.zone);
    let segments=[{...player.input,ms:dt}];
    if(player.sequencedMovement){
      const input=player.moveQueue.shift();
      segments=input?.segments??[{x:0,y:0,ms:STEP_MS}];
      if(input)player.moveAck=input.seq;
    }
    const access={surface:(x,y)=>canStand(x,y,match.props),cave:n=>ensureCave(match,n),
      expedition:match.expedition,locked:Boolean(player.mining)};
    let moved=false;
    for(const {x,y,ms,world} of segments){
      const length=Math.hypot(x,y);
      player.input={x,y};
      if(!player.connected||!length)continue;
      player.facingX=x/length;player.facingY=y/length;
      const lastX=player.x,lastY=player.y;
      const frame=worldFrame(match.terrain,player);
      const direction=world??(player.zone==='surface'?surfaceDirection(player.x,player.y,player.facingX,player.facingY):
        frame?caveDirection(frame.layout.relief,player.x,player.y,player.facingX,player.facingY):unproject(player.facingX,player.facingY));
      if(world){
        const p=project(world.x,world.y),n=Math.hypot(p.x,p.y)||1;
        player.facingX=p.x/n;player.facingY=p.y/n;
      }
      const side=player.passageSide;
      if(!frame)moveActor(player,direction,ms,canMoveInFacility);
      else if(walkWorld(match.terrain,player,direction,ms,access)){
        player.walkOrigin={zone:frame.zone,depth:frame.depth,until:match.time+650};
        zones.set(player,player.zone);
        Object.assign(player,{mining:null,mineHeld:false,mineResume:false,mineAimed:null});
        if(player.zone==='surface'&&side==='lower'){
          finishSampleTrip(match.expedition,player.id,true);
          player.health=Math.min(100,player.health+25);
        }
      }
      moved ||= player.x!==lastX||player.y!==lastY;
    }
    player.moving=moved;
    if (player.zone === 'surface') {
      updateMining(match, player, dt);
      const hit=surfaceHazardHit(match.surfaceHazards??[],player,match.time,player.hazardHits??=new Map());
      if(hit){const {health,respawn}=damagePlayer(player.health,gearDamage(player.gear,hit.damage));player.health=health;player.flashUntil=match.time+200;player.mining=null;if(respawn){Object.assign(player,respawn,{mineHeld:false,mineResume:false,mineAimed:null});clearMovement(player);}}
    }
    if (player.zone === 'cave') stepCaveMining(match, player, dt);
  }
  syncRemoteSurface(match);
  if(match.volumeWorld)reconcileVolumeSurface(match);
  if(match.units.some(u=>u.kind==='battery'))match.online=advanceEnergy(match.units,dt,match.powerOverride,match.research);
  if(match.volumeWorld){advanceVolumeHaulMatch(match,dt);advanceVolumeThermal(match.volumeWorld,match.units,dt,{programme:match.research.volume,powerOverride:match.powerOverride});}
  if (match.hasCore||match.powerOverride) tick(match.units, dt, match.oreCells,match);
  stepSurfaceTransport(match.units,match.surfaceTransport,dt,match.research);
  if(match.ecology){
    const players=[...match.players.values()].filter(p=>p.connected&&p.zone==='surface');
    const {sleep,awake}=reconcileSurfaceFauna(match.ecology,{units:match.units,props:match.props,enemies:match.enemies,players});
    if(sleep.length){const gone=new Set(sleep);match.enemies=match.enemies.filter(e=>!gone.has(e));}match.enemies.push(...awake);syncRemoteSurface(match);
    const ecology=advanceSurfaceEcology(match.ecology,{units:match.units,props:match.props,enemies:match.enemies,players,dt,hasCore:match.hasCore,wave:match.wave});
    match.enemies.push(...ecology.spawned);match.threatLevel=ecology.level;match.nextWaveAt=match.time+ecology.nextWaveIn;
    if(ecology.raidStarted){match.phase='wave';match.wave++;}
  }else if(!match.hasCore)match.nextWaveAt += dt;
  if(!match.volumeWorld)updateCombat(match, dt);else stepVolumeCombat(match,dt,p=>removeBuilding(match,p));
  if(match.volumeWorld)for(const player of match.players.values())reconcileVolumeHealth(match,player);
  if(!match.volumeWorld)for(const cave of match.caves?.values()??[match.cave])stepCave({...match,cave},dt);
  for(const [player,zone] of zones)if(player.zone!==zone)clearMovement(player);
  match.visibleRounds = match.visibleRounds.filter(round => match.time - round.time < round.duration + STEP_MS * 2);
}
