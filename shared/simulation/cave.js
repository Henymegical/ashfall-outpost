import {portalTransfer} from './underground-topology.js';
import {annexVisible} from './cave-annexes.js';
import {createCaveIndustry,stepCaveIndustry} from './cave-industry.js';
import {freightStation} from './freight.js';
import {surveyPassage,passageArrival,passageExitSide,PASSAGE_UPPER,PASSAGE_LOWER,PASSAGE_COOLDOWN,validPassageDepth} from './passage.js';
import {mineableTime,rewardExcavation,caveMineTarget,wallMineCandidate} from './cave-excavation.js';
import {createRoomTrial,stepRoomTrial} from './cave-events.js';
import {gearDamage,gearMiningTime,gearCrystalYield} from './expedition-gear.js';
import {caveOf,sectorOf,chooseCavePassage,caveArrival,crystalYield,MAX_CAVE_SECTOR} from './cave-sector.js';
import {finishSampleTrip} from './expedition.js';
import {worldShot} from './shot.js';
import { surveyCave, centerOf, TILE } from './cave-layout.js';
import { project, unproject } from './projection.js';
import { SPAWN, distanceToProp,canStand } from './world.js';
import {caveCreatureSpawns,caveCreatureReward,caveCreatureShotDamage,caveCreatureMembrane} from './cave-creatures.js';
import {createCaveCreature,stepCaveCreature,caveCanStand,caveBurstHits,caveContactHits} from './cave-creature-ai.js';
export {createCaveCreature,stepCaveCreature,caveCanStand,caveBurstHits,caveContactHits};
import { launchRound, carbine } from './combat.js';

import {CAVE_ENTRY,CAVE_MOUTH} from './terrain.js';
export {CAVE_ENTRY};
const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);

export function createCave(sector = 1) {
  const layout = surveyCave(sector);
  const veins = [], excavation = [], vents = [];
  for (const [row,line] of layout.grid.entries()) for (const [col,cell] of line.entries()) {
    const id = row * line.length + col;
    const point = { ...centerOf(col,row), id };
    if(cell==='d')excavation.push({...point,excavation:true});
    if (cell === 'c') veins.push(layout.pockets.some(p=>p.gateId===id)?{...point,sealed:true}:point);
    if (cell === 'h') vents.push({ ...point, offset:id*37 });
  }
  const enemies=caveCreatureSpawns(layout,sector).map(({home,id,species})=>createCaveCreature(home,id,species,sector));
  veins.push(...excavation);
  return { sector, layout, veins, vents, enemies, spores:[], shots:[], claimedRoomEvents:new Set(),roomTrial:createRoomTrial(),industry:createCaveIndustry() };
}

export const CAVE_APPROACH_RANGE=48;
export const caveMouthDistance=(position,mouth=CAVE_MOUTH)=>distanceToProp(position,mouth);
export const canEnterSurfaceCave=(position,mouth=CAVE_MOUTH)=>caveMouthDistance(position,mouth)<=CAVE_APPROACH_RANGE;

export function ensureCave(match,sector){
  if(!match.caves)match.caves=new Map([[1,match.cave]]);
  if(!match.caves.has(sector))match.caves.set(sector,createCave(sector));
  return match.caves.get(sector);
}
// Walkable connectors are actual intermediate spaces. The existing T shortcut
// remains compatible with saved worlds and accessibility; ordinary walking
// crosses the same geological link in both directions.
export function beginWalkPassage(match,player,link){
 if(!link||!validPassageDepth(link.depth)||match.time<(player.portalCooldown??0))return false;
 const layout=surveyPassage(match.terrain.seed,link.depth),desired=portalTransfer(match.terrain,link.depth,link.side,player.zone,player)?.position;
 const arrival=desired&&layout.open(desired.x,desired.y)?desired:passageArrival(layout,link.side);
 Object.assign(player,arrival,{zone:'passage',passageDepth:link.depth,passageSide:link.side,caveSector:link.depth,moving:false,mining:null,mineHeld:false,mineResume:false,mineAimed:null,input:{x:0,y:0}});
 return true;
}
export function finishWalkPassage(match,player){
 if(player.zone!=='passage'||!validPassageDepth(player.passageDepth))return false;
 const depth=player.passageDepth,layout=surveyPassage(match.terrain.seed,depth),side=passageExitSide(layout,player);
 if(!side)return false;
 const cameFrom=player.passageSide,desired=portalTransfer(match.terrain,depth,side,'passage',player)?.position;
 const reset={passageDepth:0,passageSide:'',portalCooldown:match.time+PASSAGE_COOLDOWN,moving:false,mining:null,mineHeld:false,mineResume:false,mineAimed:null,input:{x:0,y:0}};
 if(side===PASSAGE_UPPER&&depth===1){
  if(cameFrom===PASSAGE_LOWER&&match.expedition)finishSampleTrip(match.expedition,player.id,true);
  Object.assign(player,desired&&canStand(desired.x,desired.y,match.props)?desired:match.terrain.entry,reset,{zone:'surface',caveSector:1,health:cameFrom===PASSAGE_LOWER?Math.min(100,player.health+25):player.health});return true;
 }
 const sector=side===PASSAGE_LOWER?depth:depth-1,cave=ensureCave(match,sector),occupied=[...match.players.values()].filter(p=>p!==player&&p.zone==='cave'&&sectorOf(p)===sector);
 const arrival=desired&&caveCanStand(cave.layout,cave.veins,desired.x,desired.y)&&occupied.every(p=>distance(p,desired)>=20)?desired:caveArrival(cave.layout,side===PASSAGE_UPPER,occupied,(x,y)=>caveCanStand(cave.layout,cave.veins,x,y));
 Object.assign(player,arrival,reset,{zone:'cave',caveSector:sector});return true;
}
export function enterCave(match,player){
  const reset={input:{x:0,y:0},moving:false,mining:null,mineHeld:false,mineResume:false,mineAimed:null,passageDepth:0,passageSide:'',portalCooldown:match.time+PASSAGE_COOLDOWN};
  if(player.zone==='surface'){
    if(!canEnterSurfaceCave(player,match.terrain?.mouth??CAVE_MOUTH))return 'out-of-range';
    const cave=ensureCave(match,1),occupied=[...match.players.values()].filter(p=>p!==player&&p.zone==='cave'&&sectorOf(p)===1);
    Object.assign(player,caveArrival(cave.layout,false,occupied,(x,y)=>caveCanStand(cave.layout,cave.veins,x,y)),reset,{zone:'cave',caveSector:1});
    return null;
  }
  if(player.zone!=='cave')return 'out-of-range';
  const current=sectorOf(player),cave=caveOf(match,player),passage=chooseCavePassage(cave.layout,player,match.expedition);
  if(!passage)return 'out-of-range';
  if(passage==='locked')return 'shaft-locked';
  if(passage==='surface'){
    if(match.expedition)finishSampleTrip(match.expedition,player.id,true);
    Object.assign(player,match.terrain?.entry??CAVE_ENTRY,reset,{zone:'surface',caveSector:1,health:Math.min(100,player.health+25)});return null;
  }
  const sector=current+(passage==='descend'?1:-1);
  if(sector<1||sector>MAX_CAVE_SECTOR)return 'out-of-range';
  const next=ensureCave(match,sector),occupied=[...match.players.values()].filter(p=>p!==player&&p.zone==='cave'&&sectorOf(p)===sector);
  Object.assign(player,caveArrival(next.layout,passage==='ascend',occupied,(x,y)=>caveCanStand(next.layout,next.veins,x,y)),reset,{zone:'cave',caveSector:sector});return null;
}

export function startCaveMining(match,player,targetId=null) {
  const cave=caveOf(match,player),vein=caveMineTarget(cave.layout,cave.veins,player,targetId);
  if(!vein)return 'no-resource';
  player.mining={elapsed:0,target:{...vein,kind:vein.excavation?'excavation':vein.sealed?'sealed':'crystal'}};
  return null;
}
export function stepCaveMining(match,player,dt) {
  if(!player.mining)return;
  const activeCave=caveOf(match,player),activeTarget=player.mining.target;
  if(player.moving&&(!activeTarget.excavation||!wallMineCandidate(activeCave.layout,player,activeTarget.id))){player.mining=null;return;}
  player.mining.elapsed+=dt;
  if(player.mining.elapsed<gearMiningTime(player.gear,mineableTime(player.mining.target)))return;
  const target=player.mining.target,cave=caveOf(match,player);
  if(target.excavation){
    if(wallMineCandidate(cave.layout,player,target.id)){
      cave.layout.dug.add(target.id);cave.veins=cave.veins.filter(v=>v.id!==target.id);
      rewardExcavation(player.bag,cave.sector,target.id,cave.layout,player.gear);
    }
  }else{
    const index=cave.veins.findIndex(v=>v.id===target.id);
    if(index>=0&&distance(player,target)<56){const mined=cave.veins[index];cave.veins.splice(index,1);
      if(mined.sealed)player.bag.stone+=3;else{player.bag.crystal+=gearCrystalYield(player.gear,cave.sector,crystalYield(cave.sector));if(cave.sector>1)player.bag.resonite=(player.bag.resonite??0)+Math.min(5,cave.sector-1);}
    }
  }
  player.mining=null;
}

// Shared visual path: both the server and a client's speculative effect use
// exactly the same geometry. Damage is still decided only on the server.
export function describeCaveShot(cave,player,command,time){
  if(command.world)return worldShot(player,command,cave.enemies,carbine,time,cave.layout);
  const foot=project(player.x,player.y), origin={x:foot.x,y:foot.y-16};
  const angle=Math.atan2(command.y-origin.y,command.x-origin.x);
  const dx=Math.cos(angle),dy=Math.sin(angle);
  let end=origin,hit=null;
  for(let n=4;n<=carbine.range;n+=4) {
    const point={x:origin.x+n*dx,y:origin.y+n*dy};
    const world=unproject(point.x,point.y+16);
    if(!cave.layout.open(world.x,world.y,2))break;
    end=point;
    const enemy=cave.enemies.find(e=>{
      const p=project(e.x,e.y);
      return Math.hypot(point.x-p.x,point.y-p.y+9)<(e.hitRadius??13);
    });
    if(enemy){hit=enemy;break;}
  }
  return {round:launchRound(origin,end,time,'player',hit),facing:{x:dx,y:dy}};
}

export function caveFire(match,player,command) {
  if(!player.equipped)return 'weapon-stowed';
  if(match.time<player.aimUntil)return 'cooldown';
  player.mining=null;
  const {round,facing}=describeCaveShot(caveOf(match,player),player,command,match.time);
  Object.assign(player,{aimUntil:match.time+carbine.cooldown,aimX:facing.x,aimY:facing.y});
  const enemy=round.enemy;
  if(enemy){
    enemy.hp-=caveCreatureShotDamage(enemy,match.time);
    enemy.flash=match.time+180;
    if(enemy.hp<=0){
      player.bag.crystal+=caveCreatureReward(enemy);player.bag.membrane=(player.bag.membrane??0)+caveCreatureMembrane(enemy);
      caveOf(match,player).enemies.splice(caveOf(match,player).enemies.indexOf(enemy),1);
    }
  }
  caveOf(match,player).shots.push({x:round.origin.x,y:round.origin.y,endX:round.end.x,endY:round.end.y,
    time:round.time,duration:round.duration,source:'player',ownerId:player.id,commandId:command.id??0,
    until:round.time+round.duration+150});
  return null;
}

function hurt(match,player,damage) {
  if(match.time<player.flashUntil)return;
  player.health=Math.max(0,player.health-gearDamage(player.gear,damage));
  player.flashUntil=match.time+950;
  player.mining=null;
  if(!player.health){
    if(match.expedition)finishSampleTrip(match.expedition,player.id,false);
    Object.assign(player,{...SPAWN,zone:'surface',caveSector:1,health:55,input:{x:0,y:0},moving:false});
  }
}

export function stepCave(match,dt) {
  const cave=match.cave;
  cave.shots=cave.shots.filter(shot=>shot.until>match.time);
  if(cave.industry?.probes.length||cave.industry?.carriers?.length){
    const removed=stepCaveIndustry(freightStation(match.units??[]),cave.layout,cave.industry,cave.veins,dt);
    if(removed.length)cave.veins=cave.veins.filter(v=>!removed.includes(v.id));
  }

  const players=[...match.players.values()].filter(p=>p.connected && p.zone==='cave' && sectorOf(p)===cave.sector);
  if(!players.length){
    if(cave.roomTrial)cave.roomTrial.active=null;
    // No ambiguous, invisible windup or airborne projectile survives an
    // empty floor. HP, defeated creatures, geometry and mined veins remain.
    if(cave.occupied){
      cave.spores.length=0;cave.shots.length=0;
      for(const enemy of cave.enemies)Object.assign(enemy,{charge:0,windup:0,pulseAt:0,pulseFlashAt:0,coastUntil:0,recover:0,patrolWait:0,...(['crusher','prism','burrower'].includes(enemy.species)?{chargeLength:0,chargeTravelled:0,chargeImpactAt:0,exposedUntil:0}:null)});
    }
    cave.occupied=false;return;
  }
  cave.occupied=true;
  const burst=stepRoomTrial(cave.layout,cave.roomTrial,players,dt);
  if(burst)for(const player of players)if(player.zone==='cave'&&caveBurstHits(cave.layout,burst,player))hurt(match,player,burst.damage);
  for(const vent of cave.vents) {
    const hot=((match.time+vent.offset)%4500)/4500>.72;
    if(hot)for(const player of players)if(distance(vent,player)<42)hurt(match,player,12);
  }
  for(const enemy of cave.enemies) {
    if(!annexVisible(cave.layout,enemy))continue;
    const target=players.filter(p=>p.zone==='cave').sort((a,b)=>distance(a,enemy)-distance(b,enemy))[0];
    if(!target)continue;
    const event=stepCaveCreature(cave.layout,cave.veins,enemy,target,match.time,dt);
    if(event.spore)cave.spores.push(event.spore,...event.spores);
    if(event.contact)for(const player of players)if(player.zone==='cave'&&caveContactHits(cave.layout,event.contact,player))hurt(match,player,event.contact.damage);
    if(event.burst)for(const player of players)if(player.zone==='cave'&&caveBurstHits(cave.layout,event.burst,player))hurt(match,player,event.burst.damage);
  }
  cave.spores=cave.spores.filter(spore=>{
    spore.x+=spore.dx*225*dt/1000; spore.y+=spore.dy*225*dt/1000;
    if(match.time>spore.until || !cave.layout.open(spore.x,spore.y,3))return false;
    const victim=players.find(p=>p.zone==='cave' && distance(p,spore)<19);
    if(victim){hurt(match,victim,spore.damage??13);return false;}
    return true;
  });
}
