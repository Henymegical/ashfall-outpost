import {solarClock} from './volume-star-light.js';
import {recordVolumeDisturbance} from './volume-disturbance.js';
import {createRiftHydrology,serializeRiftHydrology,commandRiftPump,commandRiftSurvey,commandRiftRecharge,RIFT_SERVICE_CELL_KJ,riftWaterAt} from './volume-rift-facility.js';
import {normalizeVolumeSmeltingWitness} from './volume-smelting-witness.js';
import {normalizeVolumeAssemblyWitness} from './volume-assembly-witness.js';
import {isVolumeIndustryHeld} from './volume-industry-hold.js';
import {restoreMissionUnit} from './volume-mission-yard.js';
import {restoreVolumeThermal} from './volume-thermal.js';
import {volumeBatteryEnergy} from './volume-power.js';
import {withUndergroundHeadCollision} from './volume-underground-head.js';
import {normalizeVolumeAutoWitness} from './volume-auto-witness.js';
import {initializeVolumeHaul,serializeVolumeHaul,parseVolumeHaulCommand,commandVolumeHaul,stepVolumeHaulTrace,volumeHaulBuildError,volumeHaulDemolishError} from './volume-haul-match.js';
import {recordVolumeCatalogue} from './volume-catalogue.js';
import {retireVolumeMovement} from './volume-input.js';
import {restoredVolumeIdentity} from './volume-save-state.js';
import {upgradeVolumeFieldGear} from './volume-field-gear.js';
import {initializeVolumeCombat,serializeVolumeCombat,fireVolumePlayer,startVolumeRaid,lineClearVolume} from './volume-combat.js';
import {createPlanetVolume,serializePlanetVolume,volumeDepth,planetSurfaceRadius,volumeTemperature,sampleVolumeDensity,excavateVolume,manualVolumeDigPlan,vadd,vsub,vscale,vnorm,vlength,VOLUME_DIG_REACH,VOLUME_RADIUS} from './planet-volume.js';
import {createVolumePlayer,stepVolumePlayer,serializeVolumePlayer} from './planet-volume-player.js';
import {radialToVolumeGrid,canonicalVolumeCell,physicalVolumeGridGround,volumeUnitCenter,volumeFootprintLevel,volumePlacementLevel,validVolumeFootprint,volumeDistanceToFootprint,createVolumeCollisionIndex,createVolumeFootprintIndex,VOLUME_GRID_SPAWN} from './volume-grid.js';
import {volumeSurfaceProps,startVolumeUnits,createVolumeStarterDeposits} from './volume-surface.js';
import {volumeChunkKey} from './planet-volume.js';
import {createVolumeProgramme,recordVolumeEvidence,createVolumeSurvey,surveyMining,updateVolumeSurvey} from './volume-programme.js';
import {createGear} from './expedition-gear.js';
import {resourceKeys} from './inventory.js';
import {slots,supply,volumeBuildAvailable,rotateBody} from './factory.js';
import {raycastVolume} from './planet-volume-mesh.js';
import {gearMiningTime} from './expedition-gear.js';
import {propId} from './world.js';
import {registerPropIndex} from './prop-index.js';
import {unit} from './factory.js';
import {BUILD_RANGE} from './actions.js';
import {volumeLevelPlan,applyVolumeLevel,VOLUME_LEVEL_COOLDOWN,applyVolumeTerraform,volumeBrushAim,VOLUME_BRUSH_RADII,VOLUME_BRUSH_INTERVAL,VOLUME_BRUSH_REACH,applyVolumeCaveFill,VOLUME_CAVE_FILL_RADII,VOLUME_CAVE_FILL_REACH,VOLUME_CAVE_FILL_INTERVAL} from './volume-leveling.js';

// World-space authority extends the established Exostratum match (same bags,
// construction, research, factory). No actor or rock edit is client-owned.
const INSTANCE_ACTIONS=new Set(['craft','medgel-use','equip','restart']);
const DISTRICT_ACTIONS=new Set(['gear-upgrade','assembly-process','mission-yard','filter','medgel-pack','heal','transfer','build','power','rotate','demolish','power-override','power-all','industry-hold','repair']);
const MAX_WAIT=240,MAX_MOVE_QUEUE=6;
export function initializeVolumeMatch(match,raw={},{testAccess=false}={}){
 raw??={};match.solarClock=solarClock(raw.solarClock);match.volumeTestAccess=testAccess===true;match.testKitIssued=match.volumeTestAccess&&raw.testKitIssued===true;match.testBatteryIssued=match.volumeTestAccess&&raw.testBatteryIssued===true;match.testCoolerIssued=match.volumeTestAccess&&raw.testCoolerIssued===true;match.testAssemblerIssued=match.volumeTestAccess&&raw.testAssemblerIssued===true;match.testMedbayIssued=match.volumeTestAccess&&raw.testMedbayIssued===true;
 const world=match.volumeWorld=createPlanetVolume(match.terrain.seed??7,raw.volumeWorld??{});
 if(world.riftFacility)match.riftHydrology=createRiftHydrology(world.riftFacility,p=>sampleVolumeDensity(world,p),raw.riftHydrology);
 match.volumeNaturalOverrides=new Map(Array.isArray(raw.natural)?raw.natural:[]);
 const restored=Array.isArray(raw.units)?raw.units.filter(p=>slots.includes(p.kind)&&validVolumeFootprint(p)).map(p=>Object.assign(unit(p.kind,p.x,p.y,p.dir,p.portLane),p,{volumeGrid:true,volumeAutoWitness:normalizeVolumeAutoWitness(p),volumeAssemblyWitness:normalizeVolumeAssemblyWitness(p),...normalizeVolumeSmeltingWitness(p)})):null;
 match.units=restored??startVolumeUnits(unit);for(const p of match.units){p.industryHeld=isVolumeIndustryHeld(p);restoreVolumeThermal(world,p);restoreMissionUnit(p);}for(const p of match.units)if(p.kind==='battery'){p.elapsed=p.volumeBatteryFormat==='kj1'?volumeBatteryEnergy(p):0;p.process='';p.volumeBatteryFormat='kj1';}match.unitsById=new Map(match.units.map(p=>[p.id??propId(p),p]));Object.assign(match,restoredVolumeIdentity(raw,match.unitsById));
 match.volumeStarterDeposits=createVolumeStarterDeposits(world);
 match.props=registerPropIndex([...match.units,...match.volumeStarterDeposits]);match.oreCells=[...match.volumeStarterDeposits];match.natureById=new Map();
 match.volumeUpdates=new Set();match.volumeRevision=0;match.volumeRegionKey='';match.volumeNatureDirty=false;match.volumeRaw=raw;
 match.research={volume:createVolumeProgramme(raw.research?.volume)};if(match.volumeTestAccess)match.research.volume.testAccess=true;
 match.powerOverride=Boolean(raw.powerOverride);match.online=supply(match.units,match.powerOverride);
 initializeVolumeHaul(match,raw.haul);initializeVolumeCombat(match,raw.combat);if(match.phase==='wave'&&!match.volumeCombat.pendingRaids.size)match.phase='prepare';reconcileVolumeSurface(match,true);
 return match;
}
export function reconcileVolumeSurface(match,force=false){
 const w=match.volumeWorld,centers=new Map();match.volumeUnitCenters??=new WeakMap();
 const add=p=>{if(p)centers.set(volumeChunkKey(p),p);};
 for(const p of match.players.values())if(p.connected&&p.volumeActor&&volumeDepth(w,p.volumeActor.position)<60)add(p.volumeActor.position);
 for(const p of match.units){
  let entry=match.volumeUnitCenters.get(p);
  if(!entry||entry.x!==p.x||entry.y!==p.y||entry.w!==p.w||entry.h!==p.h){entry={x:p.x,y:p.y,w:p.w,h:p.h,point:volumeUnitCenter(w,p)};match.volumeUnitCenters.set(p,entry);}
  add(entry.point);
 }
 if(!centers.size)add([0,0,w.radius]);
 const signature=[...centers.keys()].sort().join('|');if(!force&&!match.volumeNatureDirty&&signature===match.volumeRegionKey)return;
 match.volumeRegionKey=signature;match.volumeNatureDirty=false;
 const nature=new Map(),old=match.natureById;
 for(const center of centers.values())for(const p of volumeSurfaceProps(w,center,match.volumeNaturalOverrides)){
  const id=propId(p);if(!nature.has(id))nature.set(id,old.get(id)??p);
 }
 // Starter and constructed footprints take priority over natural objects.
 const construction=createVolumeFootprintIndex(match.units);
 for(const [id,p] of nature)if(construction.some(p))nature.delete(id);
 match.natureById=nature;
 match.props=registerPropIndex([...match.units,...match.volumeStarterDeposits,...nature.values()]);
 match.volumeFootprintIndex=createVolumeFootprintIndex(match.props);
 match.oreCells=match.props.filter(p=>p.kind==='deposit');
 match.volumeCollision=createVolumeCollisionIndex(w,match.props);w.collideActor=withUndergroundHeadCollision(match.volumeCollision,()=>match.volumeHaul?.head);
}
export function attachVolumeActor(match,player,raw={}){
 const restored=match.volumeRaw?.players?.[player.id]??(player.id==='local'?match.volumeRaw?.localPlayer:null);
 const index=Math.max(0,match.players.size-1),offset=[[0,0],[-24,0],[24,0],[0,-24]][index%4];
 const spawn=physicalVolumeGridGround(match.volumeWorld,VOLUME_GRID_SPAWN.x+offset[0],VOLUME_GRID_SPAWN.y+offset[1]),up=vnorm(spawn);
 const actor=createVolumePlayer(match.volumeWorld,{position:vadd(spawn,vscale(up,4)),...restored?.actor,...raw});
 if(restored){for(const k of resourceKeys)if(Number.isSafeInteger(restored.bag?.[k])&&restored.bag[k]>=0)player.bag[k]=restored.bag[k];for(const k of slots)if(Number.isSafeInteger(restored.stock?.[k])&&restored.stock[k]>=0)player.stock[k]=restored.stock[k];player.savedHp=restored.savedHp??{};player.gear=createGear(restored.gear);player.equipped=restored.equipped!==false;}
 if(match.volumeTestAccess&&!match.testKitIssued){for(const kind of ['drill','belt','furnace','crate','machine','turret','lamp','feeder','freight'])player.stock[kind]=Math.max(5,player.stock[kind]??0);match.testKitIssued=true;}
 if(match.volumeTestAccess&&!match.testBatteryIssued){player.stock.battery=Math.max(5,player.stock.battery??0);match.testBatteryIssued=true;}
 if(match.volumeTestAccess&&!match.testCoolerIssued){player.stock.cooler=Math.max(5,player.stock.cooler??0);match.testCoolerIssued=true;}
 if(match.volumeTestAccess&&!match.testAssemblerIssued){player.stock.assembler=Math.max(5,player.stock.assembler??0);match.testAssemblerIssued=true;}
 if(match.volumeTestAccess&&!match.testMedbayIssued){player.stock.medbay=Math.max(5,player.stock.medbay??0);match.testMedbayIssued=true;}
 player.volumeActor=actor;player.volumeSurvey=createVolumeSurvey(restored?.survey,actor.position);player.volumeMove={seq:0,x:0,y:0,yaw:0,received:-Infinity};player.volumeQueue=[];player.volumeMine=null;player.volumeAck=0;player.volumeLastAction=0;
 syncVolumeCoordinates(match,player);reconcileVolumeSurface(match);
 return player;
}
export function clearVolumeActor(player){
 retireVolumeMovement(player);
 delete player.volumeMineResult;
}
function syncVolumeCoordinates(match,player){
 const actor=player.volumeActor,p=radialToVolumeGrid(actor.position),depth=volumeDepth(match.volumeWorld,actor.position),surface=depth<30;
 player.zone=surface?'surface':'volume';player.x=p.x;player.y=p.y;player.health=actor.health;return depth;
}
function aimVolume(world,actor,direction,reach=VOLUME_DIG_REACH){
 const origin=vadd(actor.position,vscale(actor.frame.up,16)),hit=raycastVolume(world,origin,direction,reach);
 return hit&&vlength(vsub(hit.point,actor.position))<=reach?hit:null;
}
export function parseVolumeCommand(raw){
 if(!raw||typeof raw!=='object')return null;
 if(raw.type==='volume-haul')return parseVolumeHaulCommand(raw);
 if(raw.type==='volume-rift-survey')return Number.isSafeInteger(raw.id)&&raw.id>=1&&['archive','gallery','panel','gallery-lower','gallery-report'].includes(raw.site)?{type:raw.type,id:raw.id,site:raw.site}:null;
 if(raw.type==='volume-rift-recharge')return Number.isSafeInteger(raw.id)&&raw.id>=1?{type:raw.type,id:raw.id}:null;
 if(raw.type==='volume-rift-pump')return Number.isSafeInteger(raw.id)&&raw.id>=1&&typeof raw.enabled==='boolean'&&(raw.direction===undefined||['archive','gallery'].includes(raw.direction))?{type:raw.type,id:raw.id,enabled:raw.enabled,...(raw.direction?{direction:raw.direction}:{})}:null;
 if(raw.type==='volume-move'){
  if(!Number.isSafeInteger(raw.seq)||raw.seq<1||![-1,0,1].includes(raw.x)||![-1,0,1].includes(raw.y)||!Number.isFinite(raw.yaw)||Math.abs(raw.yaw)>Math.PI*10000)return null;
  return {type:raw.type,seq:raw.seq,x:raw.x,y:raw.y,yaw:raw.yaw%(Math.PI*2),jump:raw.jump===true};
 }
 if(!['volume-mine','volume-mine-stop','volume-mine-cancel','volume-fire','volume-level','volume-backfill'].includes(raw.type)||!Number.isSafeInteger(raw.id)||raw.id<1)return null;
 if(!['volume-mine','volume-fire','volume-level','volume-backfill'].includes(raw.type))return {type:raw.type,id:raw.id};
 if(raw.targetId!==undefined&&(typeof raw.targetId!=='string'||raw.targetId.length>64))return null;
 if(!Array.isArray(raw.direction)||raw.direction.length!==3||!raw.direction.every(Number.isFinite)||vlength(raw.direction)<.8||vlength(raw.direction)>1.2)return null;
 if(raw.type==='volume-backfill'&&!VOLUME_CAVE_FILL_RADII.includes(raw.radius))return null;
 if(raw.type==='volume-level'&&(!Number.isSafeInteger(raw.x)||!Number.isSafeInteger(raw.y)||raw.x%32||raw.y%32||raw.x<0||raw.y<0||raw.x>32768||raw.y>32768))return null;
 if(raw.type==='volume-level'&&raw.point!==undefined&&(raw.stroke===undefined||!Array.isArray(raw.point)||raw.point.length!==3||!raw.point.every(Number.isFinite)))return null;
 if(raw.type==='volume-level'&&raw.restore!==undefined&&(raw.stroke===undefined||typeof raw.restore!=='boolean'))return null;
 if(raw.type==='volume-level'&&raw.stroke!==undefined&&(!Number.isSafeInteger(raw.stroke)||raw.stroke<1||!VOLUME_BRUSH_RADII.includes(raw.radius)||typeof raw.sample!=='boolean'))return null;
 return {type:raw.type,id:raw.id,direction:vnorm(raw.direction),...(raw.targetId?{targetId:raw.targetId}:{}),...(raw.type==='volume-backfill'?{radius:raw.radius}:{}),...(raw.type==='volume-level'?{x:raw.x,y:raw.y,...(raw.stroke!==undefined?{stroke:raw.stroke,radius:raw.radius,sample:raw.sample,...(raw.restore!==undefined?{restore:raw.restore}:{}),...(raw.point?{point:[...raw.point]}:{})}:{})}:{})};
}
export function volumeCommand(match,player,command){
 if(!player?.connected||!player.volumeActor)return {error:'wrong-zone'};
 if(match.phase==='lost'||match.phase==='won')return command.type==='restart'?null:{error:'match-ended'};
 if(command.type==='volume-move'){
  if(command.seq<=player.volumeMove.seq)return {error:null};
  player.volumeMove={...command,received:match.time};
  // Each server tick consumes at most one fixed duration, irrespective of how
  // many input packets a client sends. Keep only a tiny backlog for jitter.
  if(player.volumeQueue.length>=MAX_MOVE_QUEUE)player.volumeAck=player.volumeQueue.shift().seq;
  player.volumeQueue.push(player.volumeMove);
  return {error:null};
 }
 if(command.type.startsWith('volume-')){
  if(command.id<=player.volumeLastAction)return {error:'stale-action'};
  player.volumeLastAction=command.id;
  if(command.type==='volume-haul')return commandVolumeHaul(match,player,command);
  if(command.type==='volume-rift-recharge'){const actor=player.volumeActor,error=commandRiftRecharge(match.riftHydrology,actor.position,player.bag,(a,b)=>lineClearVolume(match.volumeWorld,vadd(a,vscale(actor.frame.up,16)),b));return {error,...(!error?{moved:RIFT_SERVICE_CELL_KJ}:{})};}
  if(command.type==='volume-rift-survey'){const actor=player.volumeActor;return {error:commandRiftSurvey(match.riftHydrology,actor.position,command.site,(a,b)=>lineClearVolume(match.volumeWorld,vadd(a,vscale(actor.frame.up,16)),b))};}
  if(command.type==='volume-rift-pump'){const actor=player.volumeActor;return {error:commandRiftPump(match.riftHydrology,actor.position,command.enabled,(a,b)=>lineClearVolume(match.volumeWorld,vadd(a,vscale(actor.frame.up,16)),b),command.direction)};}
  if(command.type==='volume-fire')return fireVolumePlayer(match,player,command.direction);
  if(command.type==='volume-backfill'){
   if(player.zone!=='volume')return {error:'wrong-zone'};if(match.time<(player.volumeLevelAt??0))return {error:'cooldown'};
   const actor=player.volumeActor,hit=aimVolume(match.volumeWorld,actor,command.direction,VOLUME_CAVE_FILL_REACH);
   if(!hit)return {error:'no-target'};
   const others=[...match.players.values()].filter(p=>p!==player&&p.connected&&p.volumeActor).map(p=>p.volumeActor.position);
   const result=applyVolumeCaveFill(match.volumeWorld,hit,actor.position,command.radius,others,match.volumeHaul,player.bag.stone??0);
   if(result.error)return {error:result.error};
   player.volumeMine=null;player.volumeLevelAt=match.time+VOLUME_CAVE_FILL_INTERVAL;player.bag.stone-=result.spent;
   for(const id of result.dirty)match.volumeUpdates.add(id);match.volumeRevision++;
   return {error:null,moved:result.changed};
  }
  if(command.type==='volume-level'){
   const actor=player.volumeActor;
   const isBrush=command.stroke!==undefined,sampling=isBrush&&command.sample;
   if(!isBrush&&player.zone!=='surface')return {error:'wrong-zone'};
   if(!sampling&&match.time<(player.volumeLevelAt??0))return {error:'cooldown'};
   const hit=isBrush&&command.point?volumeBrushAim(match.volumeWorld,actor,command.point,command.direction):aimVolume(match.volumeWorld,actor,command.direction,isBrush?VOLUME_BRUSH_REACH:VOLUME_DIG_REACH);
   if(!hit)return {error:'no-target'};
   const plan=isBrush?{cell:canonicalVolumeCell(hit.point),center:hit.point}:volumeLevelPlan(match.volumeWorld,hit.point);if(!plan||plan.cell.x!==command.x||plan.cell.y!==command.y)return {error:'no-target'};
   const others=[...match.players.values()].filter(p=>p!==player&&p.connected&&p.volumeActor).map(p=>p.volumeActor.position);
   let result,interval=VOLUME_LEVEL_COOLDOWN;
   if(command.stroke!==undefined){
    if(command.sample){player.volumeTerraform={stroke:command.stroke,anchor:[...hit.point],targetRadius:vlength(hit.point),radius:command.radius,restore:command.restore===true};player.volumeMine=null;if(match.time<(player.volumeLevelAt??0))return {error:null};}
    const stroke=player.volumeTerraform;if(!stroke||stroke.stroke!==command.stroke||stroke.radius!==command.radius||stroke.restore!==(command.restore===true)||vlength(vsub(stroke.anchor,hit.point))>480)return {error:'sample-height'};
    const brush={...plan,center:hit.point,targetRadius:stroke.restore?planetSurfaceRadius(match.volumeWorld,hit.point):stroke.targetRadius,radius:stroke.radius,restore:stroke.restore};result=applyVolumeTerraform(match.volumeWorld,brush,actor.position,match.props,others,player.bag.stone??0);interval=VOLUME_BRUSH_INTERVAL;
   }else result=applyVolumeLevel(match.volumeWorld,plan,actor.position,match.props,others);
   if(result.error){if(sampling&&!command.restore&&['already-level','occupied'].includes(result.error))return {error:null};return {error:result.error};}
   player.volumeMine=null;player.volumeLevelAt=match.time+interval;
   for(const [k,n] of Object.entries(result.reward))player.bag[k]=(player.bag[k]??0)+n;
   if(result.spent)player.bag.stone=Math.max(0,(player.bag.stone??0)-result.spent);
   for(const id of result.dirty)match.volumeUpdates.add(id);match.volumeRevision++;match.volumeNatureDirty=true;
   return {error:null,moved:result.changed};
  }
  if(command.type==='volume-mine-cancel'){player.volumeMine=null;return {error:null};}
  if(command.type==='volume-mine-stop'){if(player.volumeMine)player.volumeMine.held=false;return {error:null};}
  if(command.type!=='volume-mine')return {error:'unavailable'};
  const actor=player.volumeActor,target=command.targetId&&match.natureById.get(command.targetId);
  if(target&&target.kind!=='deposit'&&target.hp>0&&player.zone==='surface'&&volumeDistanceToFootprint(actor.position,target,match.volumeWorld.radius)<65){
   if(!player.volumeMine)player.volumeMine={direction:command.direction,targetId:command.targetId,elapsed:0,held:true};return {error:null};
  }
  const hit=aimVolume(match.volumeWorld,actor,command.direction);
  if(!hit)return {error:'no-target'};
  if(!player.volumeMine)player.volumeMine={direction:command.direction,elapsed:0,held:true};
  return {error:null};
 }
 // Existing commands remain the actual game's commands; only actions whose
 // physical counterpart has been migrated can reach the old district logic.
 if(command.type==='start-wave')return {error:startVolumeRaid(match,true)?null:'wave-unavailable'};
 if(command.type==='rocket-module'||command.type==='scanner')return {error:'unavailable'};
 if(command.type==='craft'&&!volumeBuildAvailable(command.kind,match.research.volume))return {error:'unavailable'};
 if(INSTANCE_ACTIONS.has(command.type))return null;
 if(player.zone!=='surface'||!DISTRICT_ACTIONS.has(command.type))return {error:'wrong-zone'};
 if(command.type==='build'){
  const p=unit(command.kind,command.x,command.y,command.dir,command.portLane);
  p.volumeGrid=true;if((p.kind!=='freight'&&!volumeBuildAvailable(p.kind,match.research.volume))||!validVolumeFootprint(p))return {error:'unavailable'};
  if(p.kind==='freight'){const error=volumeHaulBuildError(match,p);if(error)return {error};}
  if(!volumePlacementLevel(match.volumeWorld,p))return {error:'uneven-ground'};
  if(vlength(vsub(volumeUnitCenter(match.volumeWorld,p,{accurate:true}),player.volumeActor.position))>160)return {error:'too-far'};
 }
 if(command.unitId){const p=match.unitsById.get(command.unitId);if(!p)return {error:'no-target'};
  if(volumeDistanceToFootprint(player.volumeActor.position,p,match.volumeWorld.radius)>BUILD_RANGE)return {error:'out-of-range'};
  if(command.type==='demolish'&&p.kind==='missionyard'&&(p.missionStage>0||p.process==='working'))return {error:'assembly-in-progress'};
  if(command.type==='demolish'&&p.kind==='freight'){const error=volumeHaulDemolishError(match,p);if(error)return {error};}
  if(command.type==='gear-upgrade')return upgradeVolumeFieldGear(match,player,p,command.kind);
  if(command.type==='rotate'&&command.body){
   const turned=rotateBody({...p});if((p.kind!=='freight'&&!volumeBuildAvailable(p.kind,match.research.volume))||!validVolumeFootprint(turned))return {error:'unavailable'};
   if(turned.w!==p.w||turned.h!==p.h){if(!volumeFootprintLevel(match.volumeWorld,turned,7))return {error:'uneven-ground'};if((match.volumeFootprintIndex??createVolumeFootprintIndex(match.props)).some(turned,q=>q!==p&&q.kind!=='deposit'&&q.hp!==0))return {error:'occupied'};if([...match.players.values()].some(q=>q.connected&&q.zone==='surface'&&q.volumeActor&&volumeDistanceToFootprint(q.volumeActor.position,turned,match.volumeWorld.radius)<9))return {error:'player-blocking'};}
  }
 }
 return null;
}
export function stepVolumeMatchActor(match,player,dt){
 const actor=player.volumeActor;if(!actor)return;
 if(player.volumeMineResult?.impact&&match.time-player.volumeMineResult.at>1200)delete player.volumeMineResult.impact;
 actor.health=player.health;
 if(!player.connected){clearVolumeActor(player);return;}
 const input=player.volumeQueue.shift();
 if(input)player.volumeAck=input.seq;
 const active=input??(match.time-player.volumeMove.received<=MAX_WAIT?{...player.volumeMove,jump:false}:{x:0,y:0,yaw:player.volumeMove.yaw,jump:false});
 const moving=Math.hypot(active.x,active.y)>0;
 if(moving){player.volumeMine=null;player.facingX=active.x;player.facingY=-active.y;}
 const water=riftWaterAt(match.riftHydrology,actor.position),waterScale=water?.submerged?Math.max(.15,1-water.depth/22):1;
 const travel=stepVolumePlayer(match.volumeWorld,actor,{...active,jump:active.jump&&!water?.submerged,speedScale:waterScale,...(match.riftHydrology?{waterDepthAt:point=>riftWaterAt(match.riftHydrology,point)?.depth??0}:{}),preserveFacing:match.time<(player.volumeAimUntil??0)},dt);player.moving=moving&&travel>.1;player.moveAck=player.volumeAck;
 if(actor.health<=0){
  const fresh=createVolumePlayer(match.volumeWorld);Object.assign(actor,fresh);clearVolumeActor(player);player.volumeSurvey=createVolumeSurvey({},actor.position);
 }
 stepVolumeHaulTrace(match,player);
 const depth=syncVolumeCoordinates(match,player);updateVolumeSurvey(match.research.volume,player.volumeSurvey,actor.position,depth,{carried:player.bag});
 const mining=player.volumeMine;
 if(mining){
  mining.elapsed+=dt;
  if(mining.elapsed>=gearMiningTime(player.gear,1100)){
   if(mining.targetId){
    const target=match.natureById.get(mining.targetId);
    if(target&&target.hp>0&&volumeDistanceToFootprint(actor.position,target,match.volumeWorld.radius)<65){
     target.hp--;recordVolumeDisturbance(match,volumeUnitCenter(match.volumeWorld,target),.45);match.volumeNaturalOverrides.set(mining.targetId,target.hp);
     if(!target.hp){const material=target.kind==='tree'?'fiber':target.kind==='crystal'?'crystal':'stone';player.bag[material]=(player.bag[material]??0)+2;match.natureById.delete(mining.targetId);reconcileVolumeSurface(match,true);}
     player.volumeMine=mining.held&&target.hp?{...mining,elapsed:0}:null;return;
    }player.volumeMine=null;return;
   }
   const hit=aimVolume(match.volumeWorld,actor,mining.direction);
   if(hit){const plan=manualVolumeDigPlan(match.volumeWorld,hit),r=excavateVolume(match.volumeWorld,plan.center,plan.radius,{player:actor.position});
    if(!r.error){recordVolumeDisturbance(match,hit.point,Math.min(1.3,.55+(r.changed??0)*.015));for(const [k,n] of Object.entries(r.reward))player.bag[k]=(player.bag[k]??0)+n;recordVolumeEvidence(match.research.volume,'handMined',Object.values(r.reward).reduce((a,b)=>a+b,0));surveyMining(player.volumeSurvey,depth,r.reward,match.volumeWorld,r.samples);recordVolumeCatalogue(match.research.volume,match.volumeWorld,r.samples,'manual');for(const id of r.dirty)match.volumeUpdates.add(id);match.volumeRevision++;if(volumeDepth(match.volumeWorld,hit.point)<54)match.volumeNatureDirty=true;}
    // Compact cosmetic impact metadata: it describes the actual accepted cut,
    // not the latest client cursor. It is not part of save or collision state.
    const samples=r.samples??[],selected=samples.length?Array.from({length:Math.min(8,samples.length)},(_,i)=>samples[Math.floor(i*samples.length/Math.min(8,samples.length))]):[],samplePoints=selected.map(p=>p.point),sampleMaterials=selected.map(p=>p.material);
    player.volumeMineResult={...r,at:match.time,...(!r.error?{impact:{at:match.time,point:hit.point,normal:hit.normal,material:hit.material,faceRadius:plan.faceRadius,samplePoints,sampleMaterials}}:{})};
   }
   player.volumeMine=mining.held&&hit?{...mining,elapsed:0}:null;
  }
 }
}
export const projectVolumeActor=player=>({...serializeVolumePlayer(player.volumeActor),grounded:player.volumeActor.grounded,vertical:player.volumeActor.vertical,heat:player.volumeActor.heat,jumpCooldown:player.volumeActor.jumpCooldown??0,ack:player.volumeAck,moving:player.moving,connected:player.connected,facing:[player.facingX,player.facingY],mining:player.volumeMine?.elapsed??0,...(player.volumeMine&&!player.volumeMine.targetId?{miningDirection:player.volumeMine.direction}:{}),...(player.volumeMineResult?.impact?{miningImpact:player.volumeMineResult.impact}:{})});
export const serializeVolumeMatch=match=>({version:2,...(match.volumeTestAccess?{testKitIssued:match.testKitIssued,testBatteryIssued:match.testBatteryIssued,testCoolerIssued:match.testCoolerIssued,testAssemblerIssued:match.testAssemblerIssued,testMedbayIssued:match.testMedbayIssued}:{}),seed:match.volumeWorld.seed,solarClock:match.solarClock,nextId:match.nextId,wave:match.wave,phase:match.phase,volumeWorld:serializePlanetVolume(match.volumeWorld),...(match.riftHydrology?{riftHydrology:serializeRiftHydrology(match.riftHydrology)}:{}),volumeActors:Object.fromEntries([...match.players].map(([id,p])=>[id,serializeVolumePlayer(p.volumeActor)])),units:[...match.unitsById].map(([id,p])=>({...p,id,deposit:undefined})),natural:[...match.volumeNaturalOverrides],research:match.research,coreHealth:match.coreHealth,powerOverride:match.powerOverride,combat:serializeVolumeCombat(match),haul:serializeVolumeHaul(match),players:Object.fromEntries([...match.players].map(([id,p])=>[id,{actor:serializeVolumePlayer(p.volumeActor),bag:p.bag,stock:p.stock,gear:p.gear,savedHp:p.savedHp,equipped:p.equipped,survey:p.volumeSurvey}]))});
export function reconcileVolumeHealth(match,player){
 if(!player.volumeActor)return;player.volumeActor.health=player.health;syncVolumeCoordinates(match,player);
}
