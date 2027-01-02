import {wardenResonanceBand,wardenResonanceContains} from './volume-warden-resonance.js';
import {prismSporeLobes} from './volume-prism-spore.js';
import {volumeEcologyRecovery,volumeEcologyCalmSeconds} from './volume-ecology-recovery.js';
import {expireVolumeDisturbances,nearbyVolumeDisturbance,recordVolumeDisturbance} from './volume-disturbance.js';
import {restoreHabitatRecovery,scheduleHabitatRecovery,advanceHabitatRecovery,habitatGenerationId,canonicalHabitatId} from './volume-habitat-recovery.js';
import {chooseVolumeRaidDistrict,normalizeVolumeRaidDistrict} from './volume-industrial-district.js';
import {volumeFurnaceRate} from './volume-thermal.js';
import {chooseVolumeForageSite} from './volume-foraging.js';
import {retireVolumeMovement} from './volume-input.js';
import {recordVolumeEvidence,createVolumeSurvey} from './volume-programme.js';
import {VOLUME_SURFACE_BIOMES,surfaceBiomeAt,surfaceBiomeFauna,caveBiomeFauna} from './volume-biome.js';
import {orientVolumePlayer} from './planet-volume-player.js';
import {createVolumePlayer,stepVolumePlayer,volumeCanOccupy} from './planet-volume-player.js';
import {planetTangentBasis} from './planet-camera.js';
import {planetSurfaceRadius,volumeDepth,volumeGeology,volumeHabitats,sampleVolumeDensity,createVolumeLocalDensitySampler,vnorm,vlength,vsub,vadd,vscale,vdot,volumeChunkKey} from './planet-volume.js';
import {raycastVolume,raycastVolumeContact} from './planet-volume-mesh.js';
import {volumeUnitCenter,volumeDistanceToFootprint,canonicalVolumeCell,VOLUME_GRID_SIZE} from './volume-grid.js';
import {localPlanetCells,chartRadial,stablePlanetHash} from './planet-sphere.js';
import {surfaceProfile,surfaceLoot,baseThreat,volumeIndustrialPressure} from './surface-ecology.js';
import {CAVE_CREATURES,caveCreatureMembrane,caveCreatureReward,caveCreatureShotDamage} from './cave-creatures.js';
import {caveLockedChargeRadius,caveLockedChargeStep,caveLockedChargeRecovery} from './volume-cave-charge.js';
import {gearDamage} from './expedition-gear.js';
import {CORE_HEALTH} from './world.js';
import {totalCargo} from './inventory.js';
import {smeltingJob} from './materials.js';

const MAX_NATIVE=32,MAX_RAID=8,MAX_SHOTS=96,PLAYER_RANGE=370;
export const VOLUME_PLAYER_SHOT_INTERVAL=420,VOLUME_PLAYER_AIM_HOLD=300;
export const VOLUME_FAUNA_RANGES=Object.freeze({surface:{wake:2820,sleep:3200,minimum:280},cave:{wake:960,sleep:1200,minimum:80}});
const SURFACE_WAKE=VOLUME_FAUNA_RANGES.surface.wake;
const FAUNA_SCAN_MS=1250;
export const VOLUME_RAID_STALL_MS=45000,VOLUME_RAID_RETREAT_MS=20000;
const ranges=cave=>cave?VOLUME_FAUNA_RANGES.cave:VOLUME_FAUNA_RANGES.surface;
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v)),distance=(a,b)=>vlength(vsub(a,b));
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const raised=(p,h=14)=>vadd(p,vscale(vnorm(p),h));
export function initializeVolumeCombat(match,raw={}){
 raw??={};
 match.volumeCombat={enemies:new Map(),sleeping:new Map(),pendingRaids:new Map(),raidRestoreAt:0,raidRetryAt:0,killed:new Set(raw.killed??[]),shots:new Map(),serial:0,raidClock:Math.max(0,Math.min(210000,Number(raw.raidClock)||0)),raidStallMs:Math.max(0,Math.min(VOLUME_RAID_STALL_MS,Number(raw.raidStallMs)||0)),raidSampleMs:0,raidActivity:null,raidFocus:match.phase==='wave'?normalizeVolumeRaidDistrict(raw.raidFocus):null,raidCandidate:null,raidFocusAt:-Infinity,noise:0,disturbances:[],regions:'',nextFaunaScan:0,restorePending:true,sourceCache:new Map(),seen:new Set()};
 match.volumeCombat.recovery=restoreHabitatRecovery(raw.recovery,match.volumeCombat.killed);match.volumeCombat.recoveryElapsed=0;match.volumeCombat.habitatGenerations=new Map();
 for(const entry of Array.isArray(raw.habitatGenerations)?raw.habitatGenerations.slice(0,1024):[]){if(!Array.isArray(entry))continue;const [id,n]=entry;if(typeof id==='string'&&id.length<=64&&canonicalHabitatId(id)===id&&Number.isSafeInteger(n)&&n>0)match.volumeCombat.habitatGenerations.set(id,Math.min(n,100000));}
 // Persist living and cleared habitats in the new physical coordinate format.
 for(const e of Array.isArray(raw.enemies)?raw.enemies:[]){if(!e?.id||match.volumeCombat.killed.has(e.id)||!Array.isArray(e.position)||e.position.length!==3||!e.position.every(Number.isFinite)||!(e.health>0)||e.cave&&!CAVE_CREATURES[e.kind])continue;
  if(e.raid&&!e.cave&&match.phase==='wave')match.volumeCombat.pendingRaids.set(e.id,e);
  else if(!e.raid)match.volumeCombat.sleeping.set(e.id,e);
 }
 return match.volumeCombat;
}
export function lineClearVolume(world,a,b){
 const d=vsub(b,a),length=vlength(d);if(length<5)return true;
 const dir=vscale(d,1/length),hit=raycastVolumeContact(world,a,dir,Math.max(4,length-3),createVolumeLocalDensitySampler(world));
 return !hit||hit.distance>=length-5;
}
function floorPoint(world,p,cave=false){
 const up=vnorm(p);
 if(!cave){const r=planetSurfaceRadius(world,up),hit=raycastVolumeContact(world,vscale(up,r+75),vscale(up,-1),140,createVolumeLocalDensitySampler(world));if(!hit||volumeDepth(world,hit.point)>30)return null;return raised(hit.point,1.3);}
 if(sampleVolumeDensity(world,p)>-5)return null;
 const hit=raycastVolumeContact(world,p,vscale(up,-1),160,createVolumeLocalDensitySampler(world));return hit?raised(hit.point,1.5):null;
}
function createEnemy(match,id,kind,point,cave=false,raid=false,saved=null){
 const profile=cave?CAVE_CREATURES[kind]:surfaceProfile(kind),world=match.volumeWorld;
 if(!point||!volumeCanOccupy(world,point))return null;
 const actor=createVolumePlayer(world,{position:point,forward:[1,0,0]}),maxHp=cave?profile.hp:profile.health;
 actor.moveSpeed=cave?profile.chase||profile.patrol||35:profile.speed;
 const e={id,kind,cave,raid,actor,home:[...point],health:maxHp,maxHp,phase:'idle',attackAt:match.time+500,windupUntil:0,windupStart:0,lastAttackAt:0,flashUntil:0,exposedUntil:0,direction:actor.frame.forward,aim:actor.frame.forward,moving:false,walkPhase:0,targetId:null,...saved};
 e.actor=actor;e.health=clamp(saved?.health??maxHp,1,maxHp);e.formerRaid=saved?.formerRaid===true&&!raid;e.retreatMs=e.formerRaid?clamp(Number(saved?.retreatMs)||0,0,VOLUME_RAID_RETREAT_MS):0;e.phase=e.retreatMs?'retreat':'idle';e.attackAt=match.time+500;e.moving=false;e.walkPhase=Number.isFinite(saved?.walkPhase)?Math.max(0,saved.walkPhase):0;e.direction=Array.isArray(saved?.direction)&&saved.direction.length===3&&saved.direction.every(Number.isFinite)&&vlength(saved.direction)>.1?vnorm(saved.direction):actor.frame.forward;e.aim=e.direction;
 return e;
}
function spawnAround(match,center,kind,id,angle,reach,cave=false,raid=false){
 const frame=planetTangentBasis(center),base=vlength(center);
 for(let i=0;i<12;i++){
  const a=angle+i*2.399963,offset=vadd(vscale(frame.right,Math.cos(a)*reach),vscale(frame.forward,Math.sin(a)*reach)),p=vadd(center,offset),point=floorPoint(match.volumeWorld,p,cave);
  if(!point||distance(point,center)>reach+100)continue;
  if([...match.players.values()].some(p=>p.connected&&p.volumeActor&&distance(point,p.volumeActor.position)<(raid?320:cave?80:280)))continue;
  if([...match.volumeCombat.enemies.values()].some(e=>distance(e.actor.position,point)<32))continue;
  const e=createEnemy(match,id,kind,point,cave,raid);if(e){match.volumeCombat.enemies.set(id,e);return e;}
 }
 return null;
}
function habitatSources(world,position){
 const out=[],radial=vnorm(position),depth=volumeDepth(world,position);
 if(depth<120){
  for(const a of localPlanetCells(radial,{cell:384,span:3800,size:VOLUME_GRID_SIZE})){
   const n=chartRadial(a.face,(a.i+.5)*384,(a.j+.5)*384,VOLUME_GRID_SIZE),point=vscale(n,planetSurfaceRadius(world,n));
   if(distance(point,position)>SURFACE_WAKE||distance(point,[0,0,world.radius])<420)continue;
   const h=stablePlanetHash(a,world.seed^0x7d11),habitat=VOLUME_SURFACE_BIOMES[surfaceBiomeAt(world,n)].habitat;if((h%100)/100>Math.min(.9,.67*habitat))continue;
   out.push({id:'surface:'+a.face+':'+a.i+':'+a.j,center:point,radius:80,hash:h,cave:false});
  }
 }
 if(depth>10){
  for(const h of volumeHabitats(world,position,VOLUME_FAUNA_RANGES.cave.wake)){
   // The starter loop is a survey gallery, while the side and lower
   // chambers introduce actual threats as explorers descend. Do not wake
   // deeper branch defenders all at once before the gallery is explored.
   if(h.branch&&depth<h.depth-170)continue;
   out.push({...h,cave:true});
  }
  if(distance(position,world.mouth.chamber)<250)out.push({id:'cave:starter',center:world.mouth.chamber,radius:80,hash:41,cave:true,depth:225});
 }
 // Reserve the local quiet gallery's ambient animal before distant hostile
 // sites can fill the cave budget. Existing visible animals are never evicted.
 const priority=h=>h.branch==='loop'&&distance(h.center,position)<650?1:0;
 return out.sort((a,b)=>priority(b)-priority(a)||distance(a.center,position)-distance(b.center,position));
}
function restoreVolumeRaids(match,players){
 const c=match.volumeCombat,w=match.volumeWorld;if(!players.length||!c.pendingRaids.size||match.time<c.raidRestoreAt)return;c.raidRestoreAt=match.time+1000;
 for(const [id,s] of c.pendingRaids){
  let e=createEnemy(match,id,s.kind,s.position,false,true,s);
  if(!e){const floor=floorPoint(w,s.position,false);if(floor)e=createEnemy(match,id,s.kind,floor,false,true,s);}
  if(!e){const frame=planetTangentBasis(s.position);for(let i=0;i<12&&!e;i++){const a=i*2.399963,reach=18+i*5,q=vadd(s.position,vadd(vscale(frame.right,Math.cos(a)*reach),vscale(frame.forward,Math.sin(a)*reach))),floor=floorPoint(w,q,false);if(floor&&players.every(p=>distance(floor,p.volumeActor.position)>=80))e=createEnemy(match,id,s.kind,floor,false,true,s);}}
  if(e){c.enemies.set(id,e);c.pendingRaids.delete(id);}
 }
}
// A cutter makes a local acoustic disturbance, not a global invisible
// aggro meter. It only remains audible while cutting or shortly afterwards.
export function volumeHeadNoise(match){
 const h=match.volumeHaul,head=h?.head,station=h?.stationId&&match.unitsById.get(h.stationId);if(!head?.enabled||!station?.powered||h.capsule?.blocked)return null;
 const recent=Number.isFinite(head.impact?.at)&&match.time-head.impact.at>=0&&match.time-head.impact.at<8000;
 return (recent||head.process&&!head.reason)?{position:head.base,depth:volumeDepth(match.volumeWorld,head.base)}:null;
}
export function volumeHeadInvestigationTarget(match,e,range=220){
 if(!e.cave||e.kind==='lamellid'||CAVE_CREATURES[e.kind]?.passive)return null;const noise=volumeHeadNoise(match);if(!noise)return null;
 const shallow=volumeDepth(match.volumeWorld,e.home)<220,radius=Math.min(range,shallow?155:230),territory=shallow?170:270;
 if(distance(e.actor.position,noise.position)>radius||distance(e.home,noise.position)>territory)return null;
 return {investigate:true,position:noise.position};
}
export function reconcileVolumeFauna(match){
 const w=match.volumeWorld,c=match.volumeCombat,players=[...match.players.values()].filter(p=>p.connected&&p.volumeActor),playerAnchors=players.map(p=>p.volumeActor.position),headNoise=volumeHeadNoise(match),headAnchor=headNoise&&!playerAnchors.some(p=>distance(p,headNoise.position)<300)?headNoise:null,anchors=headAnchor?[...playerAnchors,headAnchor.position]:playerAnchors;restoreVolumeRaids(match,players);
 // Sleep only outside every relevant viewing band. A visible living animal
 // is never evicted to satisfy a quota, and native identities/HP persist.
 const typedAnchors=playerAnchors.flatMap(position=>{const d=volumeDepth(w,position);return [...(d<160?[{position,cave:false,depth:d}]:[]),...(d>-20?[{position,cave:true,depth:d}]:[])];});if(headAnchor)typedAnchors.push({position:headAnchor.position,cave:true,depth:headAnchor.depth});
 const nearby=(a,point,cave,limit)=>a.cave===cave&&distance(a.position,point)<limit&&(!cave||a.depth>20||Math.abs(volumeDepth(w,point)-a.depth)<175);
 for(const [id,e] of c.enemies)if(!e.raid&&!typedAnchors.some(a=>nearby(a,e.actor.position,e.cave,ranges(e.cave).sleep))){
  if(!e.formerRaid)c.sleeping.set(id,persistEnemy(e));c.enemies.delete(id);
 }
 const signature=players.map(p=>{const pos=p.volumeActor.position,d=volumeDepth(w,pos);return volumeChunkKey(pos)+':'+(d<10?'surface':d<120?'overlap':'cave');}).sort().join('|')+(headAnchor?'|head:'+volumeChunkKey(headAnchor.position):'');
 const changed=signature!==c.regions;
 if(!changed&&match.time<c.nextFaunaScan)return;
 c.regions=signature;c.nextFaunaScan=match.time+FAUNA_SCAN_MS;
 const restoring=c.restorePending&&players.length>0;c.restorePending=!players.length&&c.restorePending;
 let natives=[...c.enemies.values()].filter(e=>!e.raid).length,surfaceNatives=[...c.enemies.values()].filter(e=>!e.raid&&!e.cave).length,caveNatives=natives-surfaceNatives;
 const surfaceBudget=Math.min(MAX_NATIVE-8,10*players.filter(p=>volumeDepth(w,p.volumeActor.position)<120).length);
 // The global safety cap is not a suitable solo encounter budget: the
 // previous system filled all remaining slots underground and could put
 // 32 predators around one miner. Limit additional cave wakes/births by
 // active explorers without despawning any already visible inhabitants.
 const caveBudget=Math.min(MAX_NATIVE,8*players.filter(p=>volumeDepth(w,p.volumeActor.position)>10).length+(headAnchor?2:0));
 const permits=cave=>natives<MAX_NATIVE&&(cave?caveNatives<caveBudget:surfaceNatives<surfaceBudget);
 const register=e=>{natives++;if(e.cave)caveNatives++;else surfaceNatives++;};
 const clearBirth=(position,cave,restored=false)=>restored||anchors.every(p=>distance(position,p)>=ranges(cave).minimum);
 // New wake-ups preserve the saved position/health. If the explorer has
 // arrived directly on top of a dormant animal, wait until there is room
 // instead of flashing a hostile creature into existence. An initial save
 // load restores previously live actors before gameplay starts.
 const sleepers=[...c.sleeping].filter(([id,s])=>!c.killed.has(id)&&permits(s.cave)&&typedAnchors.some(a=>nearby(a,s.position,s.cave,ranges(s.cave).wake)));
 sleepers.sort((a,b)=>Math.min(...anchors.map(p=>distance(p,a[1].position)))-Math.min(...anchors.map(p=>distance(p,b[1].position))));
 for(const [id,s] of sleepers){if(!permits(s.cave)||!clearBirth(s.position,s.cave,restoring&&s.awake!==false)||[...c.enemies.values()].some(e=>distance(e.actor.position,s.position)<24))continue;
  const e=createEnemy(match,id,s.kind,s.position,s.cave,false,s);if(e){c.enemies.set(id,e);c.sleeping.delete(id);register(e);}}
 if(natives>=MAX_NATIVE||surfaceNatives>=surfaceBudget&&caveNatives>=caveBudget)return;
 // Allocate habitats in interleaved player order rather than filling the
 // global cap at the first connected player. Retries are bounded per scan
 // and by canonical habitat IDs, never random respawns or duplicate loot.
 for(const id of c.sourceCache.keys())if(!players.some(p=>p.id===id))c.sourceCache.delete(id);
 const queues=players.map(p=>{const position=p.volumeActor.position,d=volumeDepth(w,position),band=d<10?'surface':d<120?'overlap':'cave',prior=c.sourceCache.get(p.id);if(!prior||prior.band!==band||prior.revision!==match.volumeRevision||distance(prior.position,position)>125){const fresh={position:[...position],band,revision:match.volumeRevision,sources:habitatSources(w,position)};c.sourceCache.set(p.id,fresh);return fresh.sources;}return prior.sources;});const visited=new Set();let attempts=0;
 for(let ordinal=0;ordinal<Math.max(0,...queues.map(q=>q.length))&&natives<MAX_NATIVE&&attempts<18;ordinal++)for(const queue of queues){
  const h=queue[ordinal];if(!h||visited.has(h.id)||!permits(h.cave)||attempts>=18)continue;visited.add(h.id);
  const rare=h.cave&&h.branch!=='loop'&&h.depth>350&&h.radius>75&&h.hash%7===0,count=rare?1:h.branch==='side'||h.branch==='loop'?1:h.cave?(h.hash%4===0?2:1):2+h.hash%2;
  for(let i=0;i<count&&permits(h.cave)&&attempts<18;i++){
   const baseId=h.id+':'+i,id=habitatGenerationId(baseId,c.habitatGenerations.get(baseId));if(c.killed.has(id)||c.enemies.has(id)||c.sleeping.has(id))continue;attempts++;
   const kind=h.cave?(rare?(['warden','crusher','prism'][(Math.floor(h.depth/300)+h.hash)%3]):(h.branch==='loop'?'lamellid':h.branch==='side'?'runner':h.id==='cave:starter'?['burrower','runner'][i%2]:caveBiomeFauna(w,h.center,h.hash+i))):surfaceBiomeFauna(w,h.center,h.hash+i);
   const e=spawnAround(match,h.center,kind,id,h.hash*.618+i*2.39,h.cave?Math.min(37,h.radius*.32):38+i*18,h.cave,false);if(e)register(e);
  }
 }
}
function persistEnemy(e,awake=false){return {awake,id:e.id,kind:e.kind,cave:e.cave,raid:e.raid,position:[...e.actor.position],home:e.home,health:e.health,maxHp:e.maxHp,direction:[...e.direction],walkPhase:e.walkPhase,...(e.formerRaid?{formerRaid:true,retreatMs:Math.max(0,e.retreatMs??0)}:{})};}
export function serializeVolumeCombat(match){const c=match.volumeCombat;return {killed:[...c.killed],raidClock:c.raidClock,raidStallMs:c.raidStallMs,recovery:[...c.recovery.values()],habitatGenerations:[...c.habitatGenerations],...(c.raidFocus?{raidFocus:c.raidFocus}:{}),enemies:[...c.sleeping.values(),...c.pendingRaids.values(),...[...c.enemies.values()].map(e=>persistEnemy(e,true))]};}
function tangentDirection(actor,target){const d=vsub(target,actor.position);return vnorm(vsub(d,vscale(actor.frame.up,vdot(d,actor.frame.up))));}
function steer(match,e,target,dt,speed){
 const actor=e.actor,desired=tangentDirection(actor,target),old=[...actor.position],side=vnorm(cross(desired,actor.frame.up));
 actor.moveSpeed=speed;
 const candidates=[0,.65,-.65,1.25,-1.25],neighbors=[...match.volumeCombat.enemies.values()].filter(o=>o!==e&&distance(o.actor.position,old)<42);
 let best=desired,score=-Infinity;
 for(const a of candidates){
  const d=vnorm(vadd(vscale(desired,Math.cos(a)),vscale(side,Math.sin(a)))),p=vadd(actor.position,vscale(d,12));
  // Try the same swept geometry and low step used by the player. A creature
  // cannot see through a wall or follow a chart shortcut to another cavern.
  if(!volumeCanOccupy(match.volumeWorld,p)&&!volumeCanOccupy(match.volumeWorld,raised(p,10)))continue;
  const crowd=neighbors.reduce((n,o)=>n+Math.max(0,20-distance(o.actor.position,p))*.09,0),s=vdot(d,desired)-crowd;if(s>score){best=d;score=s;}
  // The direct free direction already achieves the maximum score. Avoid
  // four expensive swept-density alternatives unless a neighbor or rock
  // actually blocks the direct path.
  if(a===0&&crowd===0)break;
 }
 const input=score===-Infinity?{}:{x:vdot(best,actor.frame.right),y:vdot(best,actor.frame.forward)};
 stepVolumePlayer(match.volumeWorld,actor,input,dt);const traveled=distance(old,actor.position);e.moving=traveled>.3;
 if(e.moving){e.direction=vnorm(vsub(actor.position,old));e.walkPhase+=traveled*.12;}
}
// A native colony only reacts to industrial activity inside its territory.
// This set is built once, not once per creature per conveyor in a large base.
export const volumeIndustrialActivity=p=>Boolean(p.powered&&(p.kind==='machine'||p.kind==='drill'&&p.process&&p.elapsed>0&&totalCargo(p)===0||p.kind==='furnace'&&smeltingJob(p)&&volumeFurnaceRate(p)>0||['assembler','fabricator','synth'].includes(p.kind)&&volumeIndustrialPressure([p]).active>0));
export function volumeActivitySites(match){return [...match.unitsById].filter(([,p])=>p.hp>0&&volumeIndustrialActivity(p)).map(([id,unit])=>({id,unit,position:match.volumeUnitCenters?.get(unit)?.point??volumeUnitCenter(match.volumeWorld,unit)}));}
export function volumeRaidDistrict(match,sites=volumeActivitySites(match)){
 const core=match.units.find(p=>p.kind==='relay'&&p.hp>0);if(!core)return null;
 const active=sites.filter(s=>s.unit.kind!=='machine');
 const h=match.volumeHaul,station=h?.stationId&&match.unitsById.get(h.stationId);
 if(station&&volumeHaulIndustrialActive(match))active.push({id:h.stationId,unit:station,position:volumeUnitCenter(match.volumeWorld,station),weight:1.15});
 return chooseVolumeRaidDistrict(active,volumeUnitCenter(match.volumeWorld,core));
}
function selectTarget(match,e,range,sites=[]){
 const w=match.volumeWorld,origin=e.actor.position,profile=e.cave?CAVE_CREATURES[e.kind]:surfaceProfile(e.kind),shallow=e.cave&&volumeDepth(w,e.home)<220;
 // Shallow animals defend their own local chamber instead of pursuing
 // through the whole new starter network. Deep encounters keep their reach.
 if(shallow)range=Math.min(range,Math.max(105,profile.range??profile.pulseRadius??100)+35);
 const territory=e.cave?(shallow?Math.max(125,(profile.range??profile.pulseRadius??100)+35):Math.max(220,profile.range??200)):profile.territory;
 const inTerritory=point=>e.raid||distance(point,e.home)<territory+(shallow?20:range*.5);
 const players=[...match.players.values()].filter(p=>p.connected&&p.volumeActor&&distance(origin,p.volumeActor.position)<range&&inTerritory(p.volumeActor.position))
  .sort((a,b)=>distance(origin,a.volumeActor.position)-distance(origin,b.volumeActor.position));
 for(const p of players)if(lineClearVolume(w,raised(origin,11),raised(p.volumeActor.position,13)))return {player:p,position:p.volumeActor.position};
 if(e.cave){const investigate=volumeHeadInvestigationTarget(match,e,range);if(investigate)return investigate;}
 if(!e.raid&&!profile.passive&&(e.cave?(profile.chase??0)>0:profile.speed>0)){
  const disturbance=nearbyVolumeDisturbance(match,e,Math.min(range,e.cave?155:178),territory);
  if(disturbance)return {investigate:true,position:disturbance.position};
 }
 if(e.raid){const structures=match.units.filter(p=>p.hp>0).map(unit=>({unit,position:volumeUnitCenter(w,unit)})).sort((a,b)=>distance(origin,a.position)-distance(origin,b.position));return structures[0]??null;}
 if(!e.cave&&!profile.passive){
  const nearby=sites.filter(s=>distance(origin,s.position)<range&&inTerritory(s.position)).sort((a,b)=>distance(origin,a.position)-distance(origin,b.position));
  for(const s of nearby)if(lineClearVolume(w,raised(origin,11),raised(s.position,13)))return s;
 }
 return null;
}
// Only idle background patrols are staggered. Pursuit, windups, hit and
// charge physics remain at the authoritative 50 ms cadence. At the far edge
// of view the slower ambient steps are interpolated by the renderer rather
// than spending the server's entire budget walking unseen habitats.
function idlePatrolStep(e,clock,players){
 const near=Math.min(Infinity,...players.map(p=>distance(p,e.actor.position))),period=near<(e.cave?300:650)?1:near<(e.cave?780:1550)?2:4;
 if(near>(e.cave?900:2650)){e.moving=false;return 0;}
 const slot=Math.abs(Math.floor(e.home[0]+.31*e.home[1]+.17*e.home[2]))%period;
 return Math.floor(clock/50)%period===slot?Math.min(period,2):0;
}
function patrolPoint(e,time,profile){
 const frame=planetTangentBasis(e.home),angle=time*.00018+e.home[0]*.37+e.home[2]*.019,r=e.cave?22:Math.min(46,(profile.territory??150)*.28);
 return vadd(e.home,vadd(vscale(frame.right,Math.cos(angle)*r),vscale(frame.forward,Math.sin(angle)*r)));
}
function pursuitPoint(e,point,dist,reach){
 if(e.cave||!['skitter','glider'].includes(e.kind)||dist<reach+45)return point;
 const side=vnorm(cross(tangentDirection(e.actor,point),e.actor.frame.up)),idx=Number(e.id.slice(e.id.lastIndexOf(':')+1))||0,sign=idx%2?1:-1;
 return vadd(point,vscale(side,sign*Math.min(55,(dist-reach)*.32)));
}
function harmPlayer(match,p,amount){
 const actor=p.volumeActor,hp=Math.max(0,actor.health-gearDamage(p.gear,amount));
 if(!hp){const fresh=createVolumePlayer(match.volumeWorld);Object.assign(actor,fresh);p.health=100;retireVolumeMovement(p);p.volumeSurvey=createVolumeSurvey({},actor.position);}else{p.health=hp;actor.health=hp;}
 p.flashUntil=match.time+220;
}
function harmUnit(match,p,amount,destroy){
 if(p.kind==='relay'){match.coreHealth=Math.max(0,match.coreHealth-amount);if(!match.coreHealth){match.phase='lost';match.volumeCombat.enemies.clear();match.volumeCombat.shots.clear();}return;}
 p.hp=Math.max(0,p.hp-amount);p.flashUntil=match.time+180;if(!p.hp)destroy(p);
}
function enemyDamage(match,e,amount,owner=null){
 e.health-=amount;e.flashUntil=match.time+180;if(e.health>0)return false;
 const c=match.volumeCombat;c.enemies.delete(e.id);if(!e.raid){c.killed.add(e.id);scheduleHabitatRecovery(c.recovery,e);}
 if(owner){const loot=e.cave?{crystal:caveCreatureReward({species:e.kind}),membrane:caveCreatureMembrane({species:e.kind}),stone:CAVE_CREATURES[e.kind]?.passive?0:1}:surfaceLoot(e);
  for(const [k,n] of Object.entries(loot))if(n)owner.bag[k]=(owner.bag[k]??0)+n;}return true;
}
function segmentHit(a,b,c,r){
 const d=vsub(b,a),v=vsub(c,a),l=vdot(d,d),t=l?clamp(vdot(v,d)/l,0,1):0;return distance(vadd(a,vscale(d,t)),c)<=r?t:null;
}
// Stylized surface-game trajectory: advance by arc distance along the
// planet's tangent and follow actual exposed terrain at a constant clearance.
// It never replaces cave wall collision or extends the configured range.
export function surfaceRoundGround(world,radial){
 const n=vnorm(radial),r=planetSurfaceRadius(world,n),hit=raycastVolume(world,vscale(n,r+80),vscale(n,-1),140);
 return hit&&volumeDepth(world,hit.point)<35?hit.point:vscale(n,r);
}
export function surfaceRoundPath(world,start,direction,length,clearance=14){
 let up=vnorm(start),tangent=vnorm(vsub(direction,vscale(up,vdot(direction,up))));
 if(vlength(tangent)<.01)tangent=planetTangentBasis(up).forward;
 const points=[[...start]],steps=Math.max(1,Math.ceil(length/10)),a=length/steps/world.radius;
 for(let i=0;i<steps;i++){
  const n=vnorm(vadd(vscale(up,Math.cos(a)),vscale(tangent,Math.sin(a))));
  const nextTangent=vnorm(vadd(vscale(tangent,Math.cos(a)),vscale(up,-Math.sin(a))));
  points.push(vadd(surfaceRoundGround(world,n),vscale(n,clearance)));up=n;tangent=nextTangent;
 }
 return {points,direction:tangent};
}
function shot(match,origin,direction,source,{ownerId=null,damage=1,speed=740,range=PLAYER_RANGE,kind='round',surface=false}={}){
 const c=match.volumeCombat;if(c.shots.size>=MAX_SHOTS)return;
 const id='vshot:'+ ++c.serial;c.shots.set(id,{id,position:[...origin],prev:[...origin],direction:vnorm(direction),source,ownerId,damage,speed,remaining:range,kind,surface,created:match.time});
}
export function fireVolumePlayer(match,p,direction){
 if(!p.equipped)return {error:'unavailable'};
 if(match.time<(p.volumeFireAt??0))return {error:'cooldown'};
 orientVolumePlayer(p.volumeActor,direction);p.volumeFireAt=match.time+VOLUME_PLAYER_SHOT_INTERVAL;p.volumeMine=null;if(volumeDepth(match.volumeWorld,p.volumeActor.position)<35){
  const point=p.volumeActor.position,core=match.units.find(u=>u.kind==='relay'&&u.hp>0);
  recordVolumeDisturbance(match,point,.55);
  // A loud action in an empty wilderness must not magically call a raid
  // on a distant base. Only its local industrial neighbourhood accumulates exposure.
  if(core&&distance(point,volumeUnitCenter(match.volumeWorld,core))<420||volumeActivitySites(match).some(s=>distance(point,s.position)<350))match.volumeCombat.noise=Math.min(25,match.volumeCombat.noise+.45);
 }
 shot(match,raised(p.volumeActor.position),direction,'player',{ownerId:p.id,surface:volumeDepth(match.volumeWorld,p.volumeActor.position)<30});p.volumeAimUntil=match.time+VOLUME_PLAYER_AIM_HOLD;
 return {error:null};
}
function stepShots(match,dt){
 const c=match.volumeCombat,w=match.volumeWorld;
 for(const [id,s] of c.shots){
  const length=Math.min(s.remaining,s.speed*dt/1000),origin=s.position,
   path=s.surface?surfaceRoundPath(w,origin,s.direction,length):{points:[origin,vadd(origin,vscale(s.direction,length))],direction:s.direction};
  let impact=null,hitPosition=null,wallHit=false,used=0,visual=[origin];
  // Test along each short curved segment, not a single chord through a hill.
  for(let i=1;i<path.points.length;i++){
   const a=path.points[i-1],b=path.points[i],delta=vsub(b,a),distance=vlength(delta),dir=vnorm(delta);
   const terrain=s.surface?null:raycastVolume(w,a,dir,distance+4),wall=terrain?terrain.distance/Math.max(1,distance):Infinity;
   let hit=null,fraction=Math.min(1,wall);
   if(s.source==='enemy'){
    for(const p of match.players.values())if(p.connected){const t=segmentHit(a,b,raised(p.volumeActor.position,15),(s.kind==='spore'||s.kind==='prism-spore')?14:10);if(t!==null&&t<fraction){fraction=t;hit=p;}}
   }else{
    for(const e of c.enemies.values()){
     if(s.surface&&e.cave&&volumeDepth(w,e.actor.position)>35)continue;
     const radius=e.cave?(CAVE_CREATURES[e.kind]?.hitRadius??14):surfaceProfile(e.kind).bodyRadius+5,t=segmentHit(a,b,raised(e.actor.position,e.cave?12:9),radius);
     if(t!==null&&t<fraction){fraction=t;hit=e;}
    }
   }
   hitPosition=vadd(a,vscale(delta,fraction));visual.push(hitPosition);used+=length/(path.points.length-1)*fraction;
   if(hit){impact=hit;break;}if(wall<=1){wallHit=true;break;}
  }
  if(impact){if(s.source==='enemy')harmPlayer(match,impact,s.damage);else if(enemyDamage(match,impact,s.damage*(impact.cave?caveCreatureShotDamage({species:impact.kind,exposedUntil:impact.exposedUntil},match.time):1),match.players.get(s.ownerId))&&s.source==='turret'&&!match.powerOverride)recordVolumeEvidence(match.research?.volume,'turretKills');}
  s.prev=origin;s.position=hitPosition??origin;s.remaining-=used;s.direction=path.direction;s.path=s.surface?visual:undefined;
  if(impact||wallHit||s.remaining<=.001)c.shots.delete(id);
 }
}
export function volumeHaulIndustrialActive(match){
 const h=match.volumeHaul,station=h?.stationId&&match.unitsById.get(h.stationId);if(!station?.powered||h?.trace||h?.capsule?.blocked)return false;
 return Boolean(h.head?.enabled&&h.head.process&&!h.head.reason||h.capsule?.mode==='down'||h.capsule?.mode==='up');
}
// The HUD sees a quantized description of the same ecological accumulator
// that actually creates raids, not an independent timer or extra simulation.
export function projectVolumeEcology(match){
 const c=match.volumeCombat,info=c?.ecology;if(!info||!match.hasCore)return null;
 const exposure=Math.max(0,Math.min(100,Math.floor(c.raidClock/Math.max(1,info.interval)*100))),state=match.phase==='wave'?'raid':info.attracting?'rising':exposure>0?'falling':'quiet';
 const haulActive=volumeHaulIndustrialActive(match),industryActivity=Math.max(0,info.activity-(haulActive?1.15:0));
 return {state,exposure,activity:Math.round(info.activity*10)/10,industryActivity:Math.round(industryActivity*10)/10,noise:Math.round(info.noise*10)/10,haulActive,calmSeconds:state==='falling'?volumeEcologyCalmSeconds(c.raidClock,info.interval):null};
}
export function startVolumeRaid(match,manual=false){
 const c=match.volumeCombat;if(match.time<c.raidRetryAt||match.phase==='wave'||c.pendingRaids.size||[...c.enemies.values()].some(e=>e.raid)||!match.hasCore)return false;
 const core=match.units.find(p=>p.kind==='relay');if(!core)return false;
 const center=volumeUnitCenter(match.volumeWorld,core),focus=manual?{id:'core',position:center,score:0,count:0,remote:false}:volumeRaidDistrict(match),p=focus?.position??center,threat=baseThreat(match.units,c.noise,{volume:true,haulActive:volumeHaulIndustrialActive(match)}),count=Math.min(MAX_RAID,2+Math.floor(threat.pressure/2.5)+Math.min(1,Math.floor((match.research?.volume?.defendedWaves??0)/2))),heading=(match.volumeWorld.seed+match.wave*9.21)%(Math.PI*2);
 let spawned=0;for(let i=0;i<count;i++){const kind=['raider','skitter','shellback','glider'][Math.floor((i+match.wave)%4)];if(spawnAround(match,p,kind,'raid:'+(match.wave+1)+':'+i,heading+i*.55,420+i*22,false,true))spawned++;}
 if(!spawned){c.raidRetryAt=match.time+1000;return false;}match.wave++;match.phase='wave';c.raidClock=0;c.raidStallMs=0;c.raidSampleMs=0;c.raidActivity=null;c.raidFocus=focus;return true;
}
// Cave scavengers use the same physical floor and swept collision as the
// explorer. Feeding sites are real exposed rock, not invented items or ores.
function caveScavengeSite(match,e,avoid=null){
 const w=match.volumeWorld,frame=planetTangentBasis(e.home),phase=(match.time/1600+e.home[0]*.37+e.home[2]*.019)*2.399963;
 let best=null,score=-Infinity;
 for(let i=0;i<8;i++){
  const a=phase+i*2.399963,r=24+(i%3)*16,p=vadd(e.home,vadd(vscale(frame.right,Math.cos(a)*r),vscale(frame.forward,Math.sin(a)*r))),q=floorPoint(w,raised(p,20),true);
  if(!q||distance(q,e.home)>80||distance(q,e.actor.position)<12||!volumeCanOccupy(w,q)||!lineClearVolume(w,raised(e.actor.position,9),raised(q,9)))continue;
  if(avoid&&distance(q,avoid)<14)continue;
  const material=volumeGeology(w,vsub(q,vscale(vnorm(q),3))),s=(material==='stone'||material==='resonite'?50:0)-distance(q,e.actor.position)*.3;
  if(s>score){best=q;score=s;}
 }
 return best;
}
function stepCaveScavenger(match,e,profile,dt,players){
 const w=match.volumeWorld,origin=e.actor.position;
 const near=players.filter(p=>distance(origin,p)<76&&lineClearVolume(w,raised(origin,9),raised(p,12))).sort((a,b)=>distance(origin,a)-distance(origin,b))[0]??nearbyVolumeDisturbance(match,e,110,profile.territory)?.position;
 if(near){
  e.scavengeSite=null;e.scavengeUntil=0;e.scavengeStall=0;e.phase='idle';
  const away=vnorm(vsub(origin,near)),goal=vadd(origin,vscale(away,36));
  // Stay within the colony rather than flee indefinitely across the planet.
  if(distance(goal,e.home)<profile.territory||distance(goal,e.home)<distance(origin,e.home))steer(match,e,goal,dt,profile.speed*1.35);else e.moving=false;
  return;
 }
 const cadence=idlePatrolStep(e,match.time,players);if(!cadence)return;
 if(e.phase==='forage'&&match.time<e.scavengeUntil){e.moving=false;return;}
 if(e.phase==='forage'){e.lastScavengeSite=e.scavengeSite;e.scavengeSite=null;e.phase='idle';}
 if(!e.scavengeSite&&match.time>=(e.scavengeScanAt??0)){e.scavengeScanAt=match.time+1600;e.scavengeSite=caveScavengeSite(match,e,e.lastScavengeSite);}
 const target=e.scavengeSite;
 if(target){
  if(distance(origin,target)<12){const dir=tangentDirection(e.actor,target);if(vlength(dir)>.01)e.direction=dir;e.phase='forage';e.scavengeUntil=match.time+1800;e.moving=false;return;}
  steer(match,e,target,dt,profile.speed*cadence);e.scavengeStall=e.moving?0:(e.scavengeStall??0)+dt*cadence;
  if(e.scavengeStall>=1000){e.lastScavengeSite=target;e.scavengeSite=null;e.scavengeStall=0;e.scavengeScanAt=match.time+1250;}
 }else if(distance(origin,e.home)>30)steer(match,e,e.home,dt,profile.speed*.65*cadence);else e.moving=false;
}
// A stalled animal group retreats after a long, genuinely inactive encounter.
// Sample once per second; any meaningful movement or integrity change resets
// the clock. Living animals remain in the world and give no automatic loot.
export function updateVolumeRaidStall(match,dt){
 const c=match.volumeCombat;if(match.phase!=='wave'||c.pendingRaids.size)return false;
 c.raidSampleMs+=Math.max(0,dt);if(c.raidSampleMs<1000)return false;const elapsed=c.raidSampleMs;c.raidSampleMs=0;
 const raiders=[...c.enemies.values()].filter(e=>e.raid);if(!raiders.length)return false;
 const signature=[match.coreHealth,match.units.length,match.units.reduce((n,u)=>n+u.hp,0),...raiders.map(e=>e.id+':'+e.health),...[...match.players.values()].filter(p=>p.connected).map(p=>p.id+':'+p.health)].join('|');
 const previous=c.raidActivity,changed=previous&&(previous.signature!==signature||raiders.some(e=>!previous.positions.has(e.id)||distance(e.actor.position,previous.positions.get(e.id))>=24));
 if(!previous||changed)c.raidActivity={signature,positions:new Map(raiders.map(e=>[e.id,[...e.actor.position]]))};
 if(changed)c.raidStallMs=0;else if(previous)c.raidStallMs=Math.min(VOLUME_RAID_STALL_MS,c.raidStallMs+elapsed);
 if(c.raidStallMs<VOLUME_RAID_STALL_MS)return false;
 for(const e of raiders){e.raid=false;e.formerRaid=true;e.retreatMs=VOLUME_RAID_RETREAT_MS;e.phase='retreat';e.targetId=null;e.targetUnit=null;e.moving=false;}
 c.raidStallMs=0;c.raidActivity=null;return true;
}
export function stepVolumeCombat(match,dt,destroy){
 const c=match.volumeCombat,w=match.volumeWorld;if(match.phase==='lost')return;
 reconcileVolumeFauna(match);expireVolumeDisturbances(match);c.noise=Math.max(0,c.noise-dt*.000075);const threat=baseThreat(match.units,c.noise,{volume:true,haulActive:volumeHaulIndustrialActive(match)}),sites=volumeActivitySites(match),playerPositions=[...match.players.values()].filter(p=>p.connected&&p.volumeActor).map(p=>p.volumeActor.position);match.threatLevel=threat.level;
 c.recoveryElapsed+=dt;if(c.recoveryElapsed>=1000&&c.recovery.size){
  const adults=[...c.enemies.values(),...c.sleeping.values()].filter(e=>!e.raid&&!e.formerRaid&&e.health>0);
  const ready=advanceHabitatRecovery(c.recovery,c.killed,c.recoveryElapsed,playerPositions,sites,volumeHeadNoise(match),r=>adults.some(e=>e.id!==r.id&&e.kind===r.kind&&e.cave===r.cave&&distance(e.home,r.home)<(r.cave?220:650)&&lineClearVolume(w,raised(e.home,12),raised(r.home,12))));
  for(const r of ready){if(c.habitatGenerations.size<1024||c.habitatGenerations.has(r.habitat))c.habitatGenerations.set(r.habitat,Math.max(c.habitatGenerations.get(r.habitat)??0,Number(r.id.match(/:g([0-9]+)$/)?.[1])||0)+1);}
 }if(c.recoveryElapsed>=1000)c.recoveryElapsed=0;
 if(match.phase!=='wave'&&match.time>=c.raidFocusAt){c.raidFocusAt=match.time+1250;c.raidCandidate=volumeRaidDistrict(match,sites);}
 const attracting=threat.activity>=.6||c.noise>=8;c.ecology={interval:threat.interval,activity:threat.activity,noise:c.noise,attracting};
 if(match.hasCore&&match.phase!=='wave'&&!c.pendingRaids.size&&!([...c.enemies.values()].some(e=>e.raid))){
  // Exposure grows only while equipment actually works or a loud surface
  // disturbance lasts. Short alarm recedes quickly to a modest residual
  // level, then more slowly. Arrived animals and habitats remain unchanged.
  // The honest observation countdown is scaled by current exposure rate.
  const rate=attracting?clamp((threat.activity+Math.min(c.noise,15)*.12)/1.5,.4,2):0;
  c.raidClock=attracting?Math.min(210000,c.raidClock+dt*rate):volumeEcologyRecovery(c.raidClock,threat.interval,dt);
  match.nextWaveAt=match.time+(attracting?Math.max(0,(threat.interval-c.raidClock)/rate):210000);
  if(attracting&&c.raidClock>=threat.interval&&match.time>=c.raidRetryAt){if(!startVolumeRaid(match))c.raidRetryAt=match.time+1000;}
 }
 for(const e of [...c.enemies.values()]){
  if(match.phase==='lost')return;
  const profile=e.cave?CAVE_CREATURES[e.kind]:surfaceProfile(e.kind),origin=e.actor.position;
  if(e.formerRaid&&e.retreatMs>0){e.retreatMs=Math.max(0,e.retreatMs-dt);e.phase='retreat';if(distance(origin,e.home)>28)steer(match,e,e.home,dt,profile.speed*.8);else e.moving=false;if(!e.retreatMs)e.phase='idle';continue;}
  if(e.cave&&profile.passive){stepCaveScavenger(match,e,profile,dt,playerPositions);continue;}
  if(profile.passive){
   const nearby=[...match.players.values()].filter(p=>p.connected&&distance(origin,p.volumeActor.position)<85).sort((a,b)=>distance(origin,a.volumeActor.position)-distance(origin,b.volumeActor.position))[0]?.volumeActor.position??nearbyVolumeDisturbance(match,e,135,profile.territory)?.position;
   // Wild herbivores flee first, then browse living local vegetation. They
   // do not consume player resources or erase plants while unattended.
   if(nearby){e.forageSite=null;e.forageUntil=0;e.forageStall=0;e.phase='idle';const target=vadd(origin,vscale(vnorm(vsub(origin,nearby)),90));steer(match,e,target,dt,profile.speed*1.5);continue;}
   const cadence=idlePatrolStep(e,match.time,playerPositions);if(!cadence)continue;
   if(e.phase==='forage'&&match.time<e.forageUntil&&match.natureById.has(e.forageSite?.id)){e.moving=false;continue;}
   if(e.phase==='forage'){e.lastForageSite=e.forageSite?.id;e.forageSite=null;e.phase='idle';}
   if(e.forageSite&&!match.natureById.has(e.forageSite.id))e.forageSite=null;
   if(!e.forageSite&&match.time>=(e.forageScanAt??0)){
    e.forageScanAt=match.time+1600;
    e.forageSite=chooseVolumeForageSite(match,e,{avoid:e.lastForageSite,territory:profile.territory,lineClear:(a,b)=>lineClearVolume(w,raised(a,12),raised(b,12))});
   }
   e.phase='idle';
   if(e.forageSite){const target=e.forageSite.point;
    if(distance(origin,target)<=37){const direction=tangentDirection(e.actor,target);if(vlength(direction)>.01)e.direction=direction;e.phase='forage';e.forageUntil=match.time+2000;e.forageStall=0;e.moving=false;}
    else{steer(match,e,target,dt,profile.speed*.6*cadence);e.forageStall=e.moving?0:(e.forageStall??0)+dt*cadence;if(e.forageStall>=1000){e.lastForageSite=e.forageSite.id;e.forageSite=null;e.forageStall=0;e.forageScanAt=match.time+1600;}}
   }else{const target=patrolPoint(e,match.time,profile);if(distance(origin,target)>10)steer(match,e,target,dt,profile.speed*.5*cadence);else e.moving=false;}
   continue;
  }
  const target=selectTarget(match,e,e.cave?340:profile.aggro+50,sites);
  if(e.phase==='windup'){
   e.moving=false;
   if(match.time>=e.windupUntil){
    e.lastAttackAt=match.time;e.phase='recover';
    const victim=e.targetId?match.players.get(e.targetId):null,unit=e.targetUnit?match.unitsById.get(e.targetUnit):null;
    const point=victim?.volumeActor.position??(unit?volumeUnitCenter(w,unit):e.aimPoint),dist=point?(unit?volumeDistanceToFootprint(origin,unit,w.radius):distance(origin,point)):Infinity;
    if(e.attackType==='spore'){const prism=e.cave&&e.kind==='prism';for(const direction of prism?prismSporeLobes(origin,e.aim):[e.aim])shot(match,raised(origin,18),direction,'enemy',{damage:prism?7:(profile.sporeDamage??12),speed:prism?175:210,range:prism?profile.range:340,kind:prism?'prism-spore':'spore'});e.attackAt=match.time+(profile.sporeRecover??1500);if(prism)e.exposedUntil=match.time+1350;}
    else if(e.attackType==='charge'){e.phase='charge';e.chargeUntil=match.time+(profile.chargeTime??300);e.chargeHits=new Set();}
    else if(e.cave&&e.kind==='warden'&&wardenResonanceBand(profile,e.attackType)){
     const band=wardenResonanceBand(profile,e.attackType);
     for(const p of match.players.values())if(p.connected&&wardenResonanceContains(origin,p.volumeActor.position,band)&&lineClearVolume(w,raised(origin,12),raised(p.volumeActor.position,12)))harmPlayer(match,p,band.damage);
     if(e.attackType==='resonance-inner'){
      e.phase='windup';e.attackType='resonance-outer';e.windupStart=match.time;e.windupUntil=match.time+profile.resonanceSecondWindup;
     }else{e.attackAt=match.time+profile.pulseRecover;e.exposedUntil=match.time+profile.resonanceExpose;}
    }
    else{
     const reach=e.cave?profile.pulseRadius??65:profile.reach+16,amount=e.cave?profile.pulseDamage??15:profile.damage;
     if(e.attackType==='pulse'){for(const p of match.players.values())if(p.connected&&distance(origin,p.volumeActor.position)<=reach&&lineClearVolume(w,raised(origin,12),raised(p.volumeActor.position,12)))harmPlayer(match,p,amount);if(unit&&dist<=reach&&lineClearVolume(w,raised(origin,12),raised(point,12)))harmUnit(match,unit,amount,destroy);}
     else if(dist<=reach&&point&&lineClearVolume(w,raised(origin,12),raised(point,12))&&vdot(vnorm(vsub(point,origin)),e.aim)>(profile.arc??-.2)){if(victim)harmPlayer(match,victim,amount);else if(unit)harmUnit(match,unit,amount,destroy);}
     e.attackAt=match.time+(e.cave?profile.pulseRecover??1250:profile.cooldown);if(e.cave&&['crusher','prism'].includes(e.kind))e.exposedUntil=e.attackAt;
    }
   }continue;
  }
  if(e.phase==='charge'){
   const locked=e.cave&&e.kind==='crusher',old=[...e.actor.position];let wall=false;
   if(locked){const step=caveLockedChargeStep(w,e.actor,e.aim,Math.max(0,Math.min(dt,e.chargeUntil-(match.time-dt))),profile);wall=step.blocked;e.moving=step.travel>.3;if(e.moving){e.direction=step.direction;e.walkPhase+=step.travel*.12;}}
   else{const goal=vadd(old,vscale(e.aim,200));steer(match,e,goal,dt,profile.chargeSpeed??280);}
   for(const p of match.players.values())if((profile.chargeDamage??15)>0&&p.connected&&!e.chargeHits.has(p.id)&&(!locked||vlength(vsub(e.actor.position,old))>.01)){
    const fraction=segmentHit(old,e.actor.position,p.volumeActor.position,locked?caveLockedChargeRadius(profile):(profile.radius??12)+10);if(fraction===null)continue;
    if(locked){const contact=vadd(old,vscale(vsub(e.actor.position,old),fraction));if(!lineClearVolume(w,raised(contact,12),raised(p.volumeActor.position,12)))continue;}
    e.chargeHits.add(p.id);harmPlayer(match,p,profile.chargeDamage??15);
   }
   if(match.time>=e.chargeUntil||wall||!e.moving){if(e.kind==='burrower'){e.phase='windup';e.attackType='pulse';e.windupStart=match.time;e.windupUntil=match.time+680;e.targetId=null;e.targetUnit=null;e.moving=false;}else{e.phase='recover';if(locked){const r=caveLockedChargeRecovery(profile,wall);e.attackAt=match.time+r.recovery;e.exposedUntil=match.time+r.exposure;e.moving=false;}else{e.attackAt=match.time+(profile.recover??1000);e.exposedUntil=e.attackAt;}}}continue;
  }
  if(e.phase==='recover'&&match.time<e.attackAt){e.moving=false;continue;}else if(e.phase==='recover')e.phase='idle';
  if(e.phase==='investigate'&&!target?.investigate)e.phase='idle';
  if(target){
   if(target.investigate){e.phase='investigate';if(distance(origin,target.position)>34)steer(match,e,target.position,dt,(e.cave?profile.chase??40:profile.speed)*.7);else{e.direction=tangentDirection(e.actor,target.position);e.moving=false;}continue;}
   const dist=target.unit?volumeDistanceToFootprint(origin,target.unit,w.radius):distance(origin,target.position),aim=vnorm(vsub(raised(target.position,12),raised(origin,12)));
   const ranged=e.cave&&profile.sporeWindup&&(!profile.pulseRadius||dist>profile.pulseRadius),crusherClose=e.cave&&e.kind==='crusher'&&dist<(profile.pulseRadius??0)+6,charger=e.cave&&profile.chargeWindup&&dist<(profile.range??130)&&!crusherClose,pulse=e.cave&&profile.pulseRadius&&dist<profile.pulseRadius+22||!e.cave&&e.kind==='bloom';
   const reach=e.cave?(ranged?(profile.range??290):charger?profile.range:pulse?profile.pulseRadius+22:30):profile.reach+10;
   if(dist<reach&&match.time>=e.attackAt&&lineClearVolume(w,raised(origin,12),raised(target.position,12))){
    e.phase='windup';e.windupStart=match.time;e.attackType=ranged?'spore':charger?'charge':pulse?(e.cave&&e.kind==='warden'?'resonance-inner':'pulse'):'melee';e.windupUntil=match.time+(ranged?profile.sporeWindup:charger?profile.chargeWindup:pulse?(profile.pulseWindup??profile.windup??680):profile.windup??500);
    e.aim=aim;e.aimPoint=target.position;e.targetId=target.player?.id??null;e.targetUnit=target.unit?(target.id??[...match.unitsById].find(([,u])=>u===target.unit)?.[0]):null;e.moving=false;
   }else if(!ranged&&(e.cave?(profile.chase??40):profile.speed)>0&&dist>Math.min(reach,25))steer(match,e,pursuitPoint(e,target.position,dist,reach),dt,e.cave?(profile.chase??40):profile.speed);
   else e.moving=false;
  }else if(!e.raid&&(e.cave?profile.patrol:profile.speed)>0){const cadence=idlePatrolStep(e,match.time,playerPositions);if(cadence){const goal=distance(origin,e.home)>(e.cave?90:Math.max(45,profile.territory*.65))?e.home:patrolPoint(e,match.time,profile);if(distance(origin,goal)>9)steer(match,e,goal,dt,(e.cave?profile.patrol:profile.speed*.35)*cadence);else e.moving=false;}}
  else e.moving=false;
 }
 for(const [unitId,p] of match.unitsById)if(p.kind==='turret'&&p.powered&&match.time>=(p.volumeShotAt??0)){
  const origin=raised(volumeUnitCenter(w,p),22),enemy=[...c.enemies.values()].filter(e=>!e.cave&&!surfaceProfile(e.kind).passive&&distance(origin,e.actor.position)<300&&lineClearVolume(w,origin,raised(e.actor.position,9))).sort((a,b)=>distance(origin,a.actor.position)-distance(origin,b.actor.position))[0];
  if(enemy){p.volumeShotAt=match.time+550;shot(match,origin,vsub(raised(enemy.actor.position,9),origin),'turret',{ownerId:unitId,range:310,speed:780});}
 }
 stepShots(match,dt);
 updateVolumeRaidStall(match,dt);
 if(match.phase==='wave'&&!c.pendingRaids.size&&![...c.enemies.values()].some(e=>e.raid)){match.phase='prepare';c.raidFocus=null;if(!match.powerOverride&&match.coreHealth>0)recordVolumeEvidence(match.research?.volume,'defendedWaves');}
}
// Realtime visual coordinates need sub-pixel precision, not 17-digit
// floats. Authoritative actor positions and the saved habitat are untouched.
const roundWire=(n,p)=>Math.round((Number.isFinite(n)?n:0)*p)/p,vectorWire=(v,p)=>(v??[0,0,1]).map(n=>roundWire(n,p));
export const projectVolumeEnemy=e=>({id:e.id,kind:e.kind,cave:e.cave,raid:e.raid,position:vectorWire(e.actor.position,10),direction:vectorWire(e.direction,1000),aim:vectorWire(e.aim,1000),health:e.health,maxHp:e.maxHp,phase:e.phase,attackType:e.attackType,windupStart:e.windupStart,windupUntil:e.windupUntil,lastAttackAt:e.lastAttackAt,flashUntil:e.flashUntil,exposedUntil:e.exposedUntil,moving:e.moving,walkPhase:roundWire(e.walkPhase,100)});
export const projectVolumeShot=s=>({id:s.id,position:s.position,prev:s.prev,direction:s.direction,kind:s.kind,source:s.source,ownerId:s.source==='turret'?s.ownerId:undefined,path:s.path});
