import {VOLUME_SURFACE_BIOMES,surfaceBiomeAt,surfaceBiomeFauna,caveBiomeFauna} from './volume-biome.js';
import {orientVolumePlayer} from './planet-volume-player.js';
import {createVolumePlayer,stepVolumePlayer,volumeCanOccupy} from './planet-volume-player.js';
import {planetTangentBasis} from './planet-camera.js';
import {planetSurfaceRadius,volumeDepth,volumeHabitats,sampleVolumeDensity,vnorm,vlength,vsub,vadd,vscale,vdot,volumeChunkKey} from './planet-volume.js';
import {raycastVolume} from './planet-volume-mesh.js';
import {volumeUnitCenter,volumeDistanceToFootprint,canonicalVolumeCell,VOLUME_GRID_SIZE} from './volume-grid.js';
import {localPlanetCells,chartRadial,stablePlanetHash} from './planet-sphere.js';
import {surfaceProfile,surfaceLoot,baseThreat} from './surface-ecology.js';
import {CAVE_CREATURES,caveCreatureMembrane,caveCreatureReward,caveCreatureShotDamage} from './cave-creatures.js';
import {gearDamage} from './expedition-gear.js';
import {CORE_HEALTH} from './world.js';

const MAX_NATIVE=32,MAX_RAID=8,MAX_SHOTS=96,PLAYER_RANGE=370;
export const VOLUME_PLAYER_SHOT_INTERVAL=420,VOLUME_PLAYER_AIM_HOLD=300;
const SURFACE_WAKE=2200,SURFACE_SLEEP=2700;
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v)),distance=(a,b)=>vlength(vsub(a,b));
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const raised=(p,h=14)=>vadd(p,vscale(vnorm(p),h));
export function initializeVolumeCombat(match,raw={}){
 raw??={};
 match.volumeCombat={enemies:new Map(),sleeping:new Map(),killed:new Set(raw.killed??[]),shots:new Map(),serial:0,raidClock:raw.raidClock??0,noise:0,regions:'',seen:new Set()};
 // Persist living and cleared habitats in the new physical coordinate format.
 for(const e of raw.enemies??[]){if(!e.id||!Array.isArray(e.position))continue;match.volumeCombat.sleeping.set(e.id,e);}
 return match.volumeCombat;
}
export function lineClearVolume(world,a,b){
 const d=vsub(b,a),length=vlength(d);if(length<5)return true;
 const dir=vscale(d,1/length),hit=raycastVolume(world,a,dir,Math.max(4,length-3));
 return !hit||hit.distance>=length-5;
}
function floorPoint(world,p,cave=false){
 const up=vnorm(p);
 if(!cave){const r=planetSurfaceRadius(world,up),hit=raycastVolume(world,vscale(up,r+75),vscale(up,-1),140);if(!hit||volumeDepth(world,hit.point)>30)return null;return raised(hit.point,1.3);}
 if(sampleVolumeDensity(world,p)>-5)return null;
 const hit=raycastVolume(world,p,vscale(up,-1),160);return hit?raised(hit.point,1.5):null;
}
function createEnemy(match,id,kind,point,cave=false,raid=false,saved=null){
 const profile=cave?CAVE_CREATURES[kind]:surfaceProfile(kind),world=match.volumeWorld;
 if(!point||!volumeCanOccupy(world,point))return null;
 const actor=createVolumePlayer(world,{position:point,forward:[1,0,0]}),maxHp=cave?profile.hp:profile.health;
 actor.moveSpeed=cave?profile.chase||profile.patrol||35:profile.speed;
 const e={id,kind,cave,raid,actor,home:[...point],health:maxHp,maxHp,phase:'idle',attackAt:match.time+500,windupUntil:0,windupStart:0,lastAttackAt:0,flashUntil:0,exposedUntil:0,direction:actor.frame.forward,aim:actor.frame.forward,moving:false,walkPhase:0,targetId:null,...saved};
 e.actor=actor;e.health=clamp(saved?.health??maxHp,1,maxHp);e.phase='idle';e.attackAt=match.time+500;
 return e;
}
function spawnAround(match,center,kind,id,angle,reach,cave=false,raid=false){
 const frame=planetTangentBasis(center),base=vlength(center);
 for(let i=0;i<12;i++){
  const a=angle+i*2.399963,offset=vadd(vscale(frame.right,Math.cos(a)*reach),vscale(frame.forward,Math.sin(a)*reach)),p=vadd(center,offset),point=floorPoint(match.volumeWorld,p,cave);
  if(!point||distance(point,center)>reach+100)continue;
  if(!raid&&[...match.players.values()].some(p=>p.connected&&p.volumeActor&&distance(point,p.volumeActor.position)<(cave?80:280)))continue;
  if([...match.volumeCombat.enemies.values()].some(e=>distance(e.actor.position,point)<32))continue;
  const e=createEnemy(match,id,kind,point,cave,raid);if(e){match.volumeCombat.enemies.set(id,e);return e;}
 }
 return null;
}
function habitatSources(world,position){
 const out=[],radial=vnorm(position),depth=volumeDepth(world,position);
 if(depth<85){
  for(const a of localPlanetCells(radial,{cell:384,span:3300,size:VOLUME_GRID_SIZE})){
   const n=chartRadial(a.face,(a.i+.5)*384,(a.j+.5)*384,VOLUME_GRID_SIZE),point=vscale(n,planetSurfaceRadius(world,n));
   if(distance(point,position)>SURFACE_WAKE||distance(point,[0,0,world.radius])<420)continue;
   const h=stablePlanetHash(a,world.seed^0x7d11),habitat=VOLUME_SURFACE_BIOMES[surfaceBiomeAt(world,n)].habitat;if((h%100)/100>Math.min(.9,.67*habitat))continue;
   out.push({id:'surface:'+a.face+':'+a.i+':'+a.j,center:point,radius:80,hash:h,cave:false});
  }
 }
 if(depth>20){
  for(const h of volumeHabitats(world,position,650))out.push({...h,cave:true});
  if(distance(position,world.mouth.chamber)<250)out.push({id:'cave:starter',center:world.mouth.chamber,radius:80,hash:41,cave:true,depth:225});
 }
 return out.sort((a,b)=>distance(a.center,position)-distance(b.center,position));
}
function reconcileFauna(match){
 const w=match.volumeWorld,c=match.volumeCombat,players=[...match.players.values()].filter(p=>p.connected),anchors=players.map(p=>p.volumeActor.position);
 // Ordinary wildlife follows active exploration regions. Raids have their own
 // budget and are never retired by this rule, so an idle base cannot pin
 // the entire native population while the player explores.
 const typedAnchors=anchors.flatMap(position=>{const d=volumeDepth(w,position);return [...(d<95?[{position,cave:false}]:[]),...(d>15?[{position,cave:true}]:[])];});
 for(const [id,e] of c.enemies)if(!e.raid&&!typedAnchors.some(a=>a.cave===e.cave&&distance(a.position,e.actor.position)<(e.cave?1050:SURFACE_SLEEP))){
  c.sleeping.set(id,persistEnemy(e));c.enemies.delete(id);
 }
 let natives=[...c.enemies.values()].filter(e=>!e.raid).length,surfaceNatives=[...c.enemies.values()].filter(e=>!e.raid&&!e.cave).length;
 // Keep nearby habitat populations bounded and reserve capacity for caves.
 const surfaceBudget=Math.min(MAX_NATIVE-8,10*Math.max(1,players.filter(p=>volumeDepth(w,p.volumeActor.position)<85).length));
 for(const [id,s] of c.sleeping){if(natives>=MAX_NATIVE)break;if((!s.cave&&surfaceNatives>=surfaceBudget)||!typedAnchors.some(a=>a.cave===s.cave&&distance(a.position,s.position)<(s.cave?650:SURFACE_WAKE)))continue;
  const e=createEnemy(match,id,s.kind,s.position,s.cave,false,s);if(e){c.enemies.set(id,e);c.sleeping.delete(id);natives++;if(!s.cave)surfaceNatives++;}}
 const signature=players.map(p=>{const pos=p.volumeActor.position,d=volumeDepth(w,pos);return volumeChunkKey(pos)+':'+(d<20?'surface':d<85?'overlap':'cave');}).sort().join('|');if(signature===c.regions)return;c.regions=signature;
 for(const player of players)for(const h of habitatSources(w,player.volumeActor.position)){
  if(natives>=MAX_NATIVE)break;if(!h.cave&&surfaceNatives>=surfaceBudget)continue;
  const rare=h.cave&&h.depth>350&&h.radius>75&&h.hash%7===0;
  const count=rare?1:h.cave?(h.hash%4===0?2:1):2+h.hash%2;
  for(let i=0;i<count&&natives<MAX_NATIVE&&(h.cave||surfaceNatives<surfaceBudget);i++){
   const id=h.id+':'+i;if(c.killed.has(id)||c.enemies.has(id)||c.sleeping.has(id))continue;
   const kind=h.cave?(rare?(['warden','crusher','prism'][(Math.floor(h.depth/300)+h.hash)%3]):(h.id==='cave:starter'?['burrower','runner'][i%2]:caveBiomeFauna(w,h.center,h.hash+i))):surfaceBiomeFauna(w,h.center,h.hash+i);
   if(spawnAround(match,h.center,kind,id,h.hash*.618+i*2.39,h.cave?Math.min(37,h.radius*.32):38+i*18,h.cave,false)){natives++;if(!h.cave)surfaceNatives++;}
  }
 }
}
function persistEnemy(e){return {id:e.id,kind:e.kind,cave:e.cave,raid:e.raid,position:[...e.actor.position],home:e.home,health:e.health,maxHp:e.maxHp};}
export function serializeVolumeCombat(match){const c=match.volumeCombat;return {killed:[...c.killed],raidClock:c.raidClock,enemies:[...c.sleeping.values(),...[...c.enemies.values()].filter(e=>!e.raid).map(persistEnemy)]};}
function tangentDirection(actor,target){const d=vsub(target,actor.position);return vnorm(vsub(d,vscale(actor.frame.up,vdot(d,actor.frame.up))));}
function steer(match,e,target,dt,speed){
 const actor=e.actor,desired=tangentDirection(actor,target),old=[...actor.position],side=vnorm(cross(desired,actor.frame.up));
 actor.moveSpeed=speed;
 const candidates=[0,.65,-.65,1.25,-1.25];
 let best=desired,score=-Infinity;
 for(const a of candidates){
  const d=vnorm(vadd(vscale(desired,Math.cos(a)),vscale(side,Math.sin(a)))),p=vadd(actor.position,vscale(d,12));
  // Try the same swept geometry and low step used by the player. A creature
  // cannot see through a wall or follow a chart shortcut to another cavern.
  if(!volumeCanOccupy(match.volumeWorld,p)&&!volumeCanOccupy(match.volumeWorld,raised(p,10)))continue;
  const s=vdot(d,desired);if(s>score){best=d;score=s;}
 }
 const input=score===-Infinity?{}:{x:vdot(best,actor.frame.right),y:vdot(best,actor.frame.forward)};
 stepVolumePlayer(match.volumeWorld,actor,input,dt);const traveled=distance(old,actor.position);e.moving=traveled>.3;
 if(e.moving){e.direction=vnorm(vsub(actor.position,old));e.walkPhase+=traveled*.12;}
}
function selectTarget(match,e,range){
 const w=match.volumeWorld,origin=e.actor.position,players=[...match.players.values()].filter(p=>p.connected&&p.volumeActor&&distance(origin,p.volumeActor.position)<range)
  .sort((a,b)=>distance(origin,a.volumeActor.position)-distance(origin,b.volumeActor.position));
 for(const p of players)if(lineClearVolume(w,raised(origin,11),raised(p.volumeActor.position,13)))return {player:p,position:p.volumeActor.position};
 if(e.raid){const structures=match.units.filter(p=>p.hp>0).map(unit=>({unit,position:volumeUnitCenter(w,unit)})).sort((a,b)=>distance(origin,a.position)-distance(origin,b.position));return structures[0]??null;}
 return null;
}
function harmPlayer(match,p,amount){
 const actor=p.volumeActor,hp=Math.max(0,actor.health-gearDamage(p.gear,amount));
 if(!hp){const fresh=createVolumePlayer(match.volumeWorld);Object.assign(actor,fresh);p.health=100;p.volumeMine=null;p.volumeQueue.length=0;}else{p.health=hp;actor.health=hp;}
 p.flashUntil=match.time+220;
}
function harmUnit(match,p,amount,destroy){
 if(p.kind==='relay'){match.coreHealth=Math.max(0,match.coreHealth-amount);if(!match.coreHealth){match.phase='lost';match.volumeCombat.enemies.clear();match.volumeCombat.shots.clear();}return;}
 p.hp=Math.max(0,p.hp-amount);p.flashUntil=match.time+180;if(!p.hp)destroy(p);
}
function enemyDamage(match,e,amount,owner=null){
 e.health-=amount;e.flashUntil=match.time+180;if(e.health>0)return;
 const c=match.volumeCombat;c.enemies.delete(e.id);if(!e.raid)c.killed.add(e.id);
 if(owner){const loot=e.cave?{crystal:caveCreatureReward({species:e.kind}),membrane:caveCreatureMembrane({species:e.kind}),stone:1}:surfaceLoot(e);
  for(const [k,n] of Object.entries(loot))if(n)owner.bag[k]=(owner.bag[k]??0)+n;}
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
 orientVolumePlayer(p.volumeActor,direction);p.volumeFireAt=match.time+VOLUME_PLAYER_SHOT_INTERVAL;p.volumeMine=null;match.volumeCombat.noise=Math.min(25,match.volumeCombat.noise+.45);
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
    for(const p of match.players.values())if(p.connected){const t=segmentHit(a,b,raised(p.volumeActor.position,15),s.kind==='spore'?14:10);if(t!==null&&t<fraction){fraction=t;hit=p;}}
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
  if(impact){if(s.source==='enemy')harmPlayer(match,impact,s.damage);else enemyDamage(match,impact,s.damage*(impact.cave?caveCreatureShotDamage({species:impact.kind,exposedUntil:impact.exposedUntil},match.time):1),match.players.get(s.ownerId));}
  s.prev=origin;s.position=hitPosition??origin;s.remaining-=used;s.direction=path.direction;s.path=s.surface?visual:undefined;
  if(impact||wallHit||s.remaining<=.001)c.shots.delete(id);
 }
}
export function startVolumeRaid(match,manual=false){
 const c=match.volumeCombat;if([...c.enemies.values()].some(e=>e.raid)||!match.hasCore)return false;
 const core=match.units.find(p=>p.kind==='relay');if(!core)return false;
 const p=volumeUnitCenter(match.volumeWorld,core),threat=baseThreat(match.units,c.noise),count=Math.min(MAX_RAID,2+Math.floor(threat.pressure/3)+Math.min(3,match.wave)),heading=(match.volumeWorld.seed+match.wave*9.21)%(Math.PI*2);
 let spawned=0;for(let i=0;i<count;i++){const kind=['raider','skitter','shellback','glider'][Math.floor((i+match.wave)%4)];if(spawnAround(match,p,kind,'raid:'+(match.wave+1)+':'+i,heading+i*.55,420+i*22,false,true))spawned++;}
 if(!spawned)return false;match.wave++;match.phase='wave';c.raidClock=0;return true;
}
export function stepVolumeCombat(match,dt,destroy){
 const c=match.volumeCombat,w=match.volumeWorld;if(match.phase==='lost')return;
 reconcileFauna(match);c.noise=Math.max(0,c.noise-dt*.000075);const threat=baseThreat(match.units,c.noise);match.threatLevel=threat.level;
 if(match.hasCore&&!([...c.enemies.values()].some(e=>e.raid))){c.raidClock+=dt;match.nextWaveAt=match.time+Math.max(0,threat.interval-c.raidClock);if(c.raidClock>=threat.interval)startVolumeRaid(match);}
 for(const e of [...c.enemies.values()]){
  if(match.phase==='lost')return;
  const profile=e.cave?CAVE_CREATURES[e.kind]:surfaceProfile(e.kind),origin=e.actor.position;
  if(profile.passive){
   const nearby=[...match.players.values()].filter(p=>p.connected&&distance(origin,p.volumeActor.position)<85).sort((a,b)=>distance(origin,a.volumeActor.position)-distance(origin,b.volumeActor.position))[0];
   // Wild herbivores flee, then forage in a fixed territory, never attack.
   const frame=planetTangentBasis(e.home),angle=match.time*.0002+e.home[0]*.37;
   const forage=vadd(e.home,vadd(vscale(frame.right,Math.cos(angle)*38),vscale(frame.forward,Math.sin(angle)*38)));
   const target=nearby?vadd(origin,vscale(vnorm(vsub(origin,nearby.volumeActor.position)),90)):forage;
   e.phase='idle';if(distance(origin,target)>10)steer(match,e,target,dt,profile.speed*(nearby?1.5:.6));else e.moving=false;continue;
  }
  const target=selectTarget(match,e,e.cave?340:profile.aggro+50);
  if(e.phase==='windup'){
   e.moving=false;
   if(match.time>=e.windupUntil){
    e.lastAttackAt=match.time;e.phase='recover';
    const victim=e.targetId?match.players.get(e.targetId):null,unit=e.targetUnit?match.unitsById.get(e.targetUnit):null;
    const point=victim?.volumeActor.position??(unit?volumeUnitCenter(w,unit):e.aimPoint),dist=point?(unit?volumeDistanceToFootprint(origin,unit,w.radius):distance(origin,point)):Infinity;
    if(e.attackType==='spore'){shot(match,raised(origin,18),e.aim,'enemy',{damage:profile.sporeDamage??12,speed:210,range:340,kind:'spore'});e.attackAt=match.time+(profile.sporeRecover??1500);}
    else if(e.attackType==='charge'){e.phase='charge';e.chargeUntil=match.time+(profile.chargeTime??300);e.chargeHits=new Set();}
    else{
     const reach=e.cave?profile.pulseRadius??65:profile.reach+16,amount=e.cave?profile.pulseDamage??15:profile.damage;
     if(e.attackType==='pulse'){for(const p of match.players.values())if(p.connected&&distance(origin,p.volumeActor.position)<=reach&&lineClearVolume(w,raised(origin,12),raised(p.volumeActor.position,12)))harmPlayer(match,p,amount);}
     else if(dist<=reach&&point&&lineClearVolume(w,raised(origin,12),raised(point,12))&&vdot(vnorm(vsub(point,origin)),e.aim)>(profile.arc??-.2)){if(victim)harmPlayer(match,victim,amount);else if(unit)harmUnit(match,unit,amount,destroy);}
     e.attackAt=match.time+(e.cave?profile.pulseRecover??1250:profile.cooldown);if(e.cave&&['crusher','prism'].includes(e.kind))e.exposedUntil=e.attackAt;
    }
   }continue;
  }
  if(e.phase==='charge'){
   const old=[...e.actor.position],goal=vadd(old,vscale(e.aim,200));steer(match,e,goal,dt,profile.chargeSpeed??280);
   for(const p of match.players.values())if(p.connected&&!e.chargeHits.has(p.id)&&segmentHit(old,e.actor.position,p.volumeActor.position,(profile.radius??12)+10)!==null){e.chargeHits.add(p.id);harmPlayer(match,p,profile.chargeDamage??15);}
   if(match.time>=e.chargeUntil||!e.moving){e.phase='recover';e.attackAt=match.time+(profile.recover??1000);e.exposedUntil=e.attackAt;}continue;
  }
  if(e.phase==='recover'&&match.time<e.attackAt){e.moving=false;continue;}else if(e.phase==='recover')e.phase='idle';
  if(target){
   const dist=target.unit?volumeDistanceToFootprint(origin,target.unit,w.radius):distance(origin,target.position),aim=vnorm(vsub(raised(target.position,12),raised(origin,12)));
   const ranged=e.cave&&profile.sporeWindup&&(!profile.pulseRadius||dist>profile.pulseRadius),charger=e.cave&&profile.chargeWindup&&dist<(profile.range??130),pulse=e.cave&&profile.pulseRadius&&dist<profile.pulseRadius+22;
   const reach=e.cave?(ranged?(profile.range??290):charger?profile.range:pulse?profile.pulseRadius+22:30):profile.reach+10;
   if(dist<reach&&match.time>=e.attackAt&&lineClearVolume(w,raised(origin,12),raised(target.position,12))){
    e.phase='windup';e.windupStart=match.time;e.attackType=ranged?'spore':charger?'charge':pulse?'pulse':'melee';e.windupUntil=match.time+(ranged?profile.sporeWindup:charger?profile.chargeWindup:pulse?profile.pulseWindup:profile.windup??500);
    e.aim=aim;e.aimPoint=target.position;e.targetId=target.player?.id??null;e.targetUnit=target.unit?[...match.unitsById].find(([,u])=>u===target.unit)?.[0]:null;e.moving=false;
   }else if(!ranged&&dist>Math.min(reach,25))steer(match,e,target.position,dt,e.cave?(profile.chase??40):profile.speed);
   else e.moving=false;
  }else if(!e.raid&&distance(origin,e.home)>35)steer(match,e,e.home,dt,e.cave?profile.patrol:profile.speed*.35);
  else e.moving=false;
 }
 for(const [unitId,p] of match.unitsById)if(p.kind==='turret'&&p.powered&&match.time>=(p.volumeShotAt??0)){
  const origin=raised(volumeUnitCenter(w,p),22),enemy=[...c.enemies.values()].filter(e=>!e.cave&&!surfaceProfile(e.kind).passive&&distance(origin,e.actor.position)<300&&lineClearVolume(w,origin,raised(e.actor.position,9))).sort((a,b)=>distance(origin,a.actor.position)-distance(origin,b.actor.position))[0];
  if(enemy){p.volumeShotAt=match.time+550;shot(match,origin,vsub(raised(enemy.actor.position,9),origin),'turret',{ownerId:unitId,range:310,speed:780});}
 }
 stepShots(match,dt);
 if(match.phase==='wave'&&![...c.enemies.values()].some(e=>e.raid))match.phase='prepare';
}
export const projectVolumeEnemy=e=>({id:e.id,kind:e.kind,cave:e.cave,raid:e.raid,position:e.actor.position,direction:e.direction,aim:e.aim,health:e.health,maxHp:e.maxHp,phase:e.phase,attackType:e.attackType,windupStart:e.windupStart,windupUntil:e.windupUntil,lastAttackAt:e.lastAttackAt,flashUntil:e.flashUntil,exposedUntil:e.exposedUntil,moving:e.moving,walkPhase:e.walkPhase});
export const projectVolumeShot=s=>({id:s.id,position:s.position,prev:s.prev,direction:s.direction,kind:s.kind,source:s.source,ownerId:s.source==='turret'?s.ownerId:undefined,path:s.path});
