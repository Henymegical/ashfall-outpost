import {caveOf,sectorOf,chooseCavePassage,caveArrival,crystalYield,MAX_CAVE_SECTOR} from './cave-sector.js';
import {finishSampleTrip} from './expedition.js';
import {worldShot} from './shot.js';
import { surveyCave, centerOf, TILE } from './cave-layout.js';
import { project, unproject } from './projection.js';
import { SPAWN, RADIUS, distanceToProp } from './world.js';
import { launchRound, carbine } from './combat.js';

import {CAVE_ENTRY,CAVE_MOUTH} from './terrain.js';
export {CAVE_ENTRY};
const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);

export function createCave(sector = 1) {
  const layout = surveyCave(sector);
  const veins = [], vents = [];
  for (const [row,line] of layout.grid.entries()) for (const [col,cell] of line.entries()) {
    const id = row * line.length + col;
    const point = { ...centerOf(col,row), id };
    if (cell === 'c') veins.push(point);
    if (cell === 'h') vents.push({ ...point, offset:id*37 });
  }
  const enemies = layout.rooms.slice(2).map((room,index) => {
    const home = centerOf(room.x-1,room.y);
    return createCaveCreature(home,index+2);
  });
  return { sector, layout, veins, vents, enemies, spores:[], shots:[] };
}

export function createCaveCreature(home,id){
  return {...home,homeX:home.x,homeY:home.y,id,hp:3,flash:0,charge:0,recover:0,
    headingX:1,headingY:0,windup:0,aimX:0,aimY:0,patrolStep:0,patrolWait:0};
}

const creatureRadius=10;
const direction=(a,b)=>{
  const d=distance(a,b)||1;return {x:(b.x-a.x)/d,y:(b.y-a.y)/d};
};
function clearWalk(layout,veins,a,b,r=creatureRadius){
  const n=Math.max(1,Math.ceil(distance(a,b)/12));
  for(let i=1;i<=n;i++)if(!caveCanStand(layout,veins,a.x+(b.x-a.x)*i/n,a.y+(b.y-a.y)*i/n,r))return false;
  return true;
}
function patrolGoal(layout,veins,e){
  // Deterministic, room-sized destinations, not tiny oscillation around spawn.
  const home={x:e.homeX,y:e.homeY};
  for(let i=0;i<24;i++){
    const step=e.patrolStep++,angle=e.id*1.71+step*2.399963;
    const radius=60+(step%4)*19;
    const p={x:home.x+Math.cos(angle)*radius,y:home.y+Math.sin(angle)*radius};
    if(distance(e,p)>42&&clearWalk(layout,veins,e,p))return p;
  }
  return clearWalk(layout,veins,e,home)?home:null;
}
function walkCreature(layout,veins,e,heading,speed,ms,limit=Infinity){
  const movement=Math.min(speed*ms/1000,limit);
  if(movement<=0)return 0;
  const before={x:e.x,y:e.y};
  // Substeps also keep fast charges from tunnelling through small deposits.
  const steps=Math.ceil(movement/6);
  for(let i=0;i<steps;i++){
    const nx=e.x+heading.x*movement/steps,ny=e.y+heading.y*movement/steps;
    if(caveCanStand(layout,veins,nx,e.y,creatureRadius))e.x=nx;
    if(caveCanStand(layout,veins,e.x,ny,creatureRadius))e.y=ny;
  }
  return distance(before,e);
}

export function stepCaveCreature(layout,veins,e,target,time,ms){
  const ranged=e.id===3||e.id===6;
  const range=target?distance(e,target):Infinity;
  const visible=range<300&&clearWalk(layout,[],e,target,3);
  const event={spore:null,hit:false};
  const face=p=>{const d=direction(e,p);if(Math.hypot(d.x,d.y)>.01){e.headingX=d.x;e.headingY=d.y;}return d;};
  if(e.windup){
    if(time>=e.windup){
      event.spore={id:e.id+':'+e.windup,x:e.x,y:e.y,dx:e.aimX,dy:e.aimY,until:time+1700,
        originX:e.x,originY:e.y,originZ:e.aimZ??(layout.relief?.height(e.x,e.y)??0)+10,
        slope:e.aimSlope??0};
      e.windup=0;e.recover=time+2100;
    }
    return event;
  }
  if(e.charge){
    if(time<e.charge)return event;
    if(time>=e.charge+280){
      e.charge=0;e.recover=time+950;e.coastUntil=time+180;
    }else{
      walkCreature(layout,veins,e,{x:e.headingX,y:e.headingY},345,ms);
      event.hit=Boolean(target&&distance(e,target)<30);
      return event;
    }
  }
  // Recover the attack cooldown, not the feet: carry the dash direction
  // through a short deceleration and immediately resume normal locomotion.
  if(time<(e.coastUntil??0)){
    const fraction=(e.coastUntil-time)/180;
    if(walkCreature(layout,veins,e,{x:e.headingX,y:e.headingY},92+129*fraction,ms)>.01)return event;
    e.coastUntil=0;
  }
  if(visible&&time>=e.recover&&range<(ranged?290:104)){
    const d=face(target);
    if(ranged){
      e.windup=time+850;e.aimX=d.x;e.aimY=d.y;
      // Freeze altitude and vertical direction together with horizontal aim.
      e.aimZ=(layout.relief?.height(e.x,e.y)??0)+10;
      e.aimSlope=((layout.relief?.height(target.x,target.y)??0)+10-e.aimZ)/Math.max(1,range);
    }
    else e.charge=time+520;
    e.patrolGoal=null;e.patrolWait=0;
    return event;
  }
  if(visible&&!ranged){
    const d=face(target);
    if(range>35&&walkCreature(layout,veins,e,d,92,ms,range-35)>.01){e.patrolGoal=null;return event;}
  }
  if(time<e.patrolWait)return event;
  if(!e.patrolGoal)e.patrolGoal=patrolGoal(layout,veins,e);
  if(!e.patrolGoal){e.patrolWait=time+600;return event;}
  const remaining=distance(e,e.patrolGoal);
  if(remaining<3||walkCreature(layout,veins,e,face(e.patrolGoal),ranged?36:48,ms,remaining)<.01){
    e.patrolGoal=null;e.patrolWait=time+500+(e.id*193+e.patrolStep*137)%1000;
  }
  return event;
}

export const CAVE_APPROACH_RANGE=48;
export const caveMouthDistance=(position,mouth=CAVE_MOUTH)=>distanceToProp(position,mouth);
export const canEnterSurfaceCave=(position,mouth=CAVE_MOUTH)=>caveMouthDistance(position,mouth)<=CAVE_APPROACH_RANGE;

function ensureCave(match,sector){
  if(!match.caves)match.caves=new Map([[1,match.cave]]);
  if(!match.caves.has(sector))match.caves.set(sector,createCave(sector));
  return match.caves.get(sector);
}
export function enterCave(match,player){
  const reset={input:{x:0,y:0},moving:false,mining:null,mineHeld:false};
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

export function caveCanStand(layout,veins,x,y,r=RADIUS){
  if(!layout.open(x,y,r))return false;
  return !veins.some(vein=>{
    const v=vein.center??vein;
    const dx=Math.max(0,Math.abs(x-v.x)-16),dy=Math.max(0,Math.abs(y-v.y)-16);
    return dx*dx+dy*dy<r*r;
  });
}
export function startCaveMining(match,player) {
  const vein=caveOf(match,player).veins.filter(v=>distance(v,player)<56)
    .sort((a,b)=>distance(a,player)-distance(b,player))[0];
  if(!vein)return 'no-resource';
  player.mining={elapsed:0,target:{...vein,kind:'crystal'}};
  return null;
}

export function stepCaveMining(match,player,dt) {
  if(player.moving)player.mining=null;
  if(!player.mining)return;
  player.mining.elapsed+=dt;
  if(player.mining.elapsed<1100)return;
  const target=player.mining.target;
  const cave=caveOf(match,player);
  const index=cave.veins.findIndex(v=>v.id===target.id);
  if(index>=0 && distance(player,target)<56){cave.veins.splice(index,1);player.bag.crystal+=crystalYield(cave.sector);}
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
      return Math.hypot(point.x-p.x,point.y-p.y+9)<13;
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
    enemy.hp--;
    enemy.flash=match.time+180;
    if(enemy.hp<=0)caveOf(match,player).enemies.splice(caveOf(match,player).enemies.indexOf(enemy),1);
  }
  caveOf(match,player).shots.push({x:round.origin.x,y:round.origin.y,endX:round.end.x,endY:round.end.y,
    time:round.time,duration:round.duration,source:'player',ownerId:player.id,commandId:command.id??0,
    until:round.time+round.duration+150});
  return null;
}

function hurt(match,player,damage) {
  if(match.time<player.flashUntil)return;
  player.health=Math.max(0,player.health-damage);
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
  const players=[...match.players.values()].filter(p=>p.connected && p.zone==='cave' && sectorOf(p)===cave.sector);
  if(!players.length)return;
  for(const vent of cave.vents) {
    const hot=((match.time+vent.offset)%4500)/4500>.72;
    if(hot)for(const player of players)if(distance(vent,player)<42)hurt(match,player,12);
  }
  for(const enemy of cave.enemies) {
    const target=players.filter(p=>p.zone==='cave').sort((a,b)=>distance(a,enemy)-distance(b,enemy))[0];
    if(!target)continue;
    const event=stepCaveCreature(cave.layout,cave.veins,enemy,target,match.time,dt);
    if(event.spore)cave.spores.push(event.spore);
    if(event.hit)hurt(match,target,17);
  }
  cave.spores=cave.spores.filter(spore=>{
    spore.x+=spore.dx*225*dt/1000; spore.y+=spore.dy*225*dt/1000;
    if(match.time>spore.until || !cave.layout.open(spore.x,spore.y,3))return false;
    const victim=players.find(p=>p.zone==='cave' && distance(p,spore)<19);
    if(victim){hurt(match,victim,13);return false;}
    return true;
  });
}
