import {createPlanetVolume,serializePlanetVolume,volumeDepth,volumeTemperature,excavateVolume,vadd,vsub,vscale,vnorm,vlength,VOLUME_DIG_REACH,VOLUME_RADIUS} from './planet-volume.js';
import {createVolumePlayer,stepVolumePlayer,serializeVolumePlayer} from './planet-volume-player.js';
import {legacyVolumeGrid,inVolumeBaseGrid,volumeGridGround,volumeLevelFootprint,volumePropCollision,LEGACY_ORIGIN} from './volume-chart.js';
import {raycastVolume} from './planet-volume-mesh.js';
import {gearMiningTime} from './expedition-gear.js';
import {canStand,propId} from './world.js';
import {registerPropIndex} from './prop-index.js';
import {unit} from './factory.js';
import {BUILD_RANGE} from './actions.js';

// World-space authority extends the established Ashfall match (same bags,
// construction, research, factory). No actor or rock edit is client-owned.
const INSTANCE_ACTIONS=new Set(['craft','medgel-use','equip','restart']);
const DISTRICT_ACTIONS=new Set(['gear-upgrade','assembly-process','filter','dock-route','dock-recover','medgel-pack','heal','rocket-module','transfer','build','power','rotate','demolish','power-override','power-all','repair','start-wave','scanner']);
const MAX_WAIT=240,MAX_MOVE_QUEUE=6;
export function initializeVolumeMatch(match,raw={}){
 const world=match.volumeWorld=createPlanetVolume(match.terrain.seed??7,raw.volumeWorld??{});
 match.props=registerPropIndex(match.props.filter(p=>p.kind!=='cave'&&Math.hypot(p.x-LEGACY_ORIGIN.x,p.y-LEGACY_ORIGIN.y)<950));
 match.oreCells=match.props.filter(p=>p.kind==='deposit');match.natureById=new Map([...match.natureById].filter(([,p])=>match.props.includes(p)));
 match.surfaceFinds=[];match.surfaceHazards=[];match.baseSurfaceHazards=[];match.remoteWorld=null;
 world.collideActor=position=>volumePropCollision(world,position,match.props);
 match.volumeUpdates=new Set();match.volumeRevision=0;
 return match;
}
export function attachVolumeActor(match,player,raw={}){
 const spawn=volumeGridGround(match.volumeWorld,player.x,player.y),up=vnorm(spawn);
 const actor=createVolumePlayer(match.volumeWorld,{position:vadd(spawn,vscale(up,4)),...raw});
 player.volumeActor=actor;player.volumeMove={seq:0,x:0,y:0,yaw:0,received:-Infinity};player.volumeQueue=[];player.volumeMine=null;player.volumeAck=0;player.volumeLastAction=0;
 syncVolumeCoordinates(match,player);
 return player;
}
export function clearVolumeActor(player){
 if(!player.volumeActor)return;
 player.volumeQueue.length=0;player.volumeMove={...player.volumeMove,x:0,y:0,received:-Infinity};player.volumeMine=null;
}
function syncVolumeCoordinates(match,player){
 const actor=player.volumeActor,p=legacyVolumeGrid(actor.position),surface=volumeDepth(match.volumeWorld,actor.position)<30&&inVolumeBaseGrid(p);
 player.zone=surface?'surface':'volume';player.x=p?.x??50000;player.y=p?.y??50000;player.health=actor.health;
}
function aimVolume(world,actor,direction){
 const origin=vadd(actor.position,vscale(actor.frame.up,16)),hit=raycastVolume(world,origin,direction,VOLUME_DIG_REACH);
 return hit&&vlength(vsub(hit.point,actor.position))<=VOLUME_DIG_REACH?hit:null;
}
export function parseVolumeCommand(raw){
 if(!raw||typeof raw!=='object')return null;
 if(raw.type==='volume-move'){
  if(!Number.isSafeInteger(raw.seq)||raw.seq<1||![-1,0,1].includes(raw.x)||![-1,0,1].includes(raw.y)||!Number.isFinite(raw.yaw)||Math.abs(raw.yaw)>Math.PI*10000)return null;
  return {type:raw.type,seq:raw.seq,x:raw.x,y:raw.y,yaw:raw.yaw%(Math.PI*2)};
 }
 if(!['volume-mine','volume-mine-stop','volume-mine-cancel'].includes(raw.type)||!Number.isSafeInteger(raw.id)||raw.id<1)return null;
 if(raw.type!=='volume-mine')return {type:raw.type,id:raw.id};
 if(!Array.isArray(raw.direction)||raw.direction.length!==3||!raw.direction.every(Number.isFinite)||vlength(raw.direction)<.8||vlength(raw.direction)>1.2)return null;
 return {type:raw.type,id:raw.id,direction:vnorm(raw.direction)};
}
export function volumeCommand(match,player,command){
 if(!player?.connected||!player.volumeActor)return {error:'wrong-zone'};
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
  if(command.type==='volume-mine-cancel'){player.volumeMine=null;return {error:null};}
  if(command.type==='volume-mine-stop'){if(player.volumeMine)player.volumeMine.held=false;return {error:null};}
  if(command.type!=='volume-mine')return {error:'unavailable'};
  const actor=player.volumeActor,hit=aimVolume(match.volumeWorld,actor,command.direction);
  if(!hit)return {error:'no-target'};
  if(!player.volumeMine)player.volumeMine={direction:command.direction,elapsed:0,held:true};
  return {error:null};
 }
 // Existing commands remain the actual game's commands; only actions whose
 // physical counterpart has been migrated can reach the old district logic.
 if(INSTANCE_ACTIONS.has(command.type))return null;
 if(player.zone!=='surface'||!DISTRICT_ACTIONS.has(command.type))return {error:'wrong-zone'};
 if(command.type==='build'){
  const p=unit(command.kind,command.x,command.y,command.dir,command.portLane);
  if(['freight','caveprobe','dock'].includes(p.kind)||!inVolumeBaseGrid(p))return {error:'unavailable'};
  if(!volumeLevelFootprint(match.volumeWorld,p.x,p.y,p.w,p.h,7))return {error:'uneven-ground'};
  if(vlength(vsub(volumeGridGround(match.volumeWorld,p.x+p.w/2,p.y+p.h/2,{accurate:true}),player.volumeActor.position))>160)return {error:'too-far'};
 }
 if(command.unitId){const p=match.unitsById.get(command.unitId);if(!p)return {error:'no-target'};
  if(vlength(vsub(volumeGridGround(match.volumeWorld,p.x+p.w/2,p.y+p.h/2,{accurate:true}),player.volumeActor.position))>BUILD_RANGE+Math.max(p.w,p.h)/2)return {error:'out-of-range'};
 }
 return null;
}
export function stepVolumeMatchActor(match,player,dt){
 const actor=player.volumeActor;if(!actor)return;
 actor.health=player.health;
 if(!player.connected){clearVolumeActor(player);return;}
 const input=player.volumeQueue.shift();
 if(input)player.volumeAck=input.seq;
 const active=input??(match.time-player.volumeMove.received<=MAX_WAIT?player.volumeMove:{x:0,y:0,yaw:player.volumeMove.yaw});
 const moving=Math.hypot(active.x,active.y)>0;
 if(moving){player.volumeMine=null;player.facingX=active.x;player.facingY=-active.y;}
 const travel=stepVolumePlayer(match.volumeWorld,actor,active,dt);player.moving=moving&&travel>.1;player.moveAck=player.volumeAck;
 if(actor.health<=0){
  const fresh=createVolumePlayer(match.volumeWorld);Object.assign(actor,fresh);clearVolumeActor(player);
 }
 syncVolumeCoordinates(match,player);
 const mining=player.volumeMine;
 if(mining){
  mining.elapsed+=dt;
  if(mining.elapsed>=gearMiningTime(player.gear,1100)){
   const hit=aimVolume(match.volumeWorld,actor,mining.direction);
   if(hit){const r=excavateVolume(match.volumeWorld,vsub(hit.point,vscale(hit.normal,12)),26,{player:actor.position});
    if(!r.error){for(const [k,n] of Object.entries(r.reward))player.bag[k]=(player.bag[k]??0)+n;for(const id of r.dirty)match.volumeUpdates.add(id);match.volumeRevision++;}
    player.volumeMineResult={...r,at:match.time};
   }
   player.volumeMine=mining.held&&hit?{...mining,elapsed:0}:null;
  }
 }
}
export const projectVolumeActor=player=>({...serializeVolumePlayer(player.volumeActor),grounded:player.volumeActor.grounded,vertical:player.volumeActor.vertical,heat:player.volumeActor.heat,ack:player.volumeAck,moving:player.moving,connected:player.connected,facing:[player.facingX,player.facingY],mining:player.volumeMine?.elapsed??0});
export const serializeVolumeMatch=match=>({volumeWorld:serializePlanetVolume(match.volumeWorld),volumeActors:Object.fromEntries([...match.players].map(([id,p])=>[id,serializeVolumePlayer(p.volumeActor)]))});
export function reconcileVolumeHealth(match,player){
 const actor=player.volumeActor;if(!actor)return;
 // Existing surface hazards/combat can respawn at the relay. Turn that
 // established outcome into a physical spawn, not a lingering chart teleport.
 const grid=legacyVolumeGrid(actor.position);
 if(player.zone==='surface'&&grid&&Math.hypot(grid.x-player.x,grid.y-player.y)>10){
  const at=volumeGridGround(match.volumeWorld,player.x,player.y),restored=createVolumePlayer(match.volumeWorld,{position:vadd(at,vscale(vnorm(at),4)),health:player.health});
  Object.assign(actor,restored);clearVolumeActor(player);
 }else actor.health=player.health;
 syncVolumeCoordinates(match,player);
}
