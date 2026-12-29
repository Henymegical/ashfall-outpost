import { surveyCave, centerOf, TILE } from './cave-layout.js';
import { project, unproject } from './projection.js';
import { SPAWN } from './world.js';
import { launchRound, carbine } from './combat.js';

export const CAVE_ENTRY = { x: 800, y: 800 };
const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);

export function createCave(sector = 1) {
  const layout = surveyCave(sector);
  const veins = [], beacons = [], vents = [];
  for (const [row,line] of layout.grid.entries()) for (const [col,cell] of line.entries()) {
    const id = row * line.length + col;
    const point = { ...centerOf(col,row), id };
    if (cell === 'c') veins.push(point);
    if (cell === 's') beacons.push(point);
    if (cell === 'h') vents.push({ ...point, offset:id*37 });
  }
  const enemies = layout.rooms.slice(2).map((room,index) => {
    const home = centerOf(room.x-1,room.y);
    return { ...home, homeX:home.x, homeY:home.y, id:index+2, hp:3, flash:0,
      charge:0, recover:0, headingX:1, headingY:0, windup:0, aimX:0, aimY:0 };
  });
  return { sector, layout, veins, beacons, vents, enemies, spores:[], shots:[], signals:[] };
}

export function enterCave(match, player) {
  if (player.zone === 'surface') {
    if(distance(player,CAVE_ENTRY)>=62)return 'out-of-range';
    const start={x:match.cave.layout.exit.x,y:match.cave.layout.exit.y-TILE};
    const occupied=[...match.players.values()].filter(other=>other!==player && other.zone==='cave');
    const spawn=[[0,0],[24,0],[-24,0],[0,-24]]
      .map(([x,y])=>({x:start.x+x,y:start.y+y}))
      .find(point=>match.cave.layout.open(point.x,point.y) && occupied.every(other=>distance(point,other)>=20)) ?? start;
    Object.assign(player, { ...spawn,
      zone:'cave',input:{x:0,y:0},moving:false,mining:null,mineHeld:false, caveSamples:[]});
    return null;
  }
  if(player.zone !== 'cave' || distance(player,match.cave.layout.exit)>=55)return 'out-of-range';
  let reward=0;
  for(const id of player.caveSamples) if(!match.cave.signals.includes(id)) {
    match.cave.signals.push(id); reward+=2;
  }
  player.bag.metal+=reward;
  Object.assign(player, { ...CAVE_ENTRY, zone:'surface', health:Math.min(100,player.health+25),
    input:{x:0,y:0},moving:false,mining:null,mineHeld:false,caveSamples:[] });
  if(match.cave.signals.length===3 && ![...match.players.values()].some(p=>p.zone==='cave')) {
    match.cave=createCave(match.cave.sector+1);
  }
  return null;
}

export function caveInteract(match, player) {
  const beacon=match.cave.beacons.find(p=>distance(player,p)<57);
  if(!beacon)return 'no-target';
  if(!player.caveSamples.includes(beacon.id))player.caveSamples.push(beacon.id);
  return null;
}

export function startCaveMining(match,player) {
  const vein=match.cave.veins.filter(v=>distance(v,player)<56)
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
  const index=match.cave.veins.findIndex(v=>v.id===target.id);
  if(index>=0 && distance(player,target)<56){match.cave.veins.splice(index,1);player.bag.crystal+=2;}
  player.mining=null;
}

// Shared visual path: both the server and a client's speculative effect use
// exactly the same geometry. Damage is still decided only on the server.
export function describeCaveShot(cave,player,command,time){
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
  const {round,facing}=describeCaveShot(match.cave,player,command,match.time);
  Object.assign(player,{aimUntil:match.time+carbine.cooldown,aimX:facing.x,aimY:facing.y});
  const enemy=round.enemy;
  if(enemy){
    enemy.hp--;
    enemy.flash=match.time+180;
    if(enemy.hp<=0)match.cave.enemies.splice(match.cave.enemies.indexOf(enemy),1);
  }
  match.cave.shots.push({x:round.origin.x,y:round.origin.y,endX:round.end.x,endY:round.end.y,
    time:round.time,duration:round.duration,source:'player',ownerId:player.id,commandId:command.id??0,
    until:round.time+round.duration+150});
  return null;
}

function hurt(match,player,damage) {
  if(match.time<player.flashUntil)return;
  player.health=Math.max(0,player.health-damage);
  player.flashUntil=match.time+950;
  player.mining=null;
  if(!player.health)Object.assign(player,{...SPAWN,zone:'surface',health:55,
    input:{x:0,y:0},moving:false,caveSamples:[]});
}

export function stepCave(match,dt) {
  const cave=match.cave;
  cave.shots=cave.shots.filter(shot=>shot.until>match.time);
  const players=[...match.players.values()].filter(p=>p.connected && p.zone==='cave');
  if(!players.length) {
    if(cave.signals.length===3)match.cave=createCave(cave.sector+1);
    return;
  }
  for(const vent of cave.vents) {
    const hot=((match.time+vent.offset)%4500)/4500>.72;
    if(hot)for(const player of players)if(distance(vent,player)<42)hurt(match,player,12);
  }
  for(const enemy of cave.enemies) {
    const target=players.filter(p=>p.zone==='cave').sort((a,b)=>distance(a,enemy)-distance(b,enemy))[0];
    if(!target)continue;
    const range=distance(enemy,target);
    if(enemy.id===3 || enemy.id===6) {
      if(range<290 && match.time>=enemy.recover && !enemy.windup) {
        enemy.windup=match.time+850;
        enemy.aimX=(target.x-enemy.x)/Math.max(1,range);
        enemy.aimY=(target.y-enemy.y)/Math.max(1,range);
      }
      if(enemy.windup && match.time>=enemy.windup) {
        cave.spores.push({x:enemy.x,y:enemy.y,dx:enemy.aimX,dy:enemy.aimY,until:match.time+1700});
        enemy.windup=0; enemy.recover=match.time+2100;
      }
      continue;
    }
    if(!enemy.charge && match.time>=enemy.recover && range<104) {
      enemy.charge=match.time+520;
      enemy.headingX=(target.x-enemy.x)/Math.max(1,range);
      enemy.headingY=(target.y-enemy.y)/Math.max(1,range);
    }
    let speed=range<300?92:0;
    if(enemy.charge) {
      speed=match.time<enemy.charge?0:345;
      if(match.time>=enemy.charge && range<30)hurt(match,target,17);
      if(match.time>enemy.charge+280){enemy.charge=0;enemy.recover=match.time+950;}
    } else {
      enemy.headingX=(target.x-enemy.x)/Math.max(1,range);
      enemy.headingY=(target.y-enemy.y)/Math.max(1,range);
      if(match.time<enemy.recover)speed=0;
    }
    const nx=enemy.x+enemy.headingX*speed*dt/1000,ny=enemy.y+enemy.headingY*speed*dt/1000;
    if(cave.layout.open(nx,enemy.y))enemy.x=nx;
    if(cave.layout.open(enemy.x,ny))enemy.y=ny;
  }
  cave.spores=cave.spores.filter(spore=>{
    spore.x+=spore.dx*225*dt/1000; spore.y+=spore.dy*225*dt/1000;
    if(match.time>spore.until || !cave.layout.open(spore.x,spore.y,3))return false;
    const victim=players.find(p=>p.zone==='cave' && distance(p,spore)<19);
    if(victim){hurt(match,victim,13);return false;}
    return true;
  });
}
