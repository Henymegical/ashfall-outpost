import {filterPropsNear} from './prop-index.js';
import {assemblyState,smeltingJob} from './materials.js';
import {dampenerFactor} from './base-energy.js';
import {surfaceDetour} from './surface-nav.js';
import {mixSeed,randomSource} from './geography.js';
import {canStand,distanceToProp} from './world.js';
import {terrainLineClear} from './terrain.js';
import {totalCargo} from './inventory.js';

// A small, bounded ecology. These are native species with different rules,
// not alternate skins of the same rush attacker. The server and solo call
// these same pure simulation functions; clients render only their state.
export const SURFACE_SPECIES=Object.freeze({
  skitter:{health:2,speed:162,aggro:175,territory:195,reach:24,windup:310,cooldown:920,damage:6,bodyRadius:7,loot:'fiber'},
  shellback:{health:5,speed:82,aggro:205,territory:235,reach:34,windup:650,cooldown:1650,damage:13,bodyRadius:11,loot:'stone'},
  bloom:{health:3,speed:0,aggro:92,territory:0,reach:68,windup:820,cooldown:2400,damage:12,bodyRadius:8,loot:'fiber'},
  mimic:{health:4,speed:35,aggro:126,territory:105,reach:74,windup:900,cooldown:2100,damage:14,bodyRadius:10,loot:'stone',arc:.7},
  glider:{health:2,speed:195,aggro:205,territory:220,reach:25,windup:440,cooldown:1450,damage:7,bodyRadius:7,loot:'fiber',arc:.45},
  roottrap:{health:5,speed:0,aggro:132,territory:0,reach:96,windup:1120,cooldown:2700,damage:17,bodyRadius:10,loot:'fiber',arc:.76},
  grazer:{health:2,speed:57,aggro:0,territory:105,reach:0,windup:0,cooldown:0,damage:0,bodyRadius:9,loot:'fiber',passive:true},
  raider:{health:3,speed:115,aggro:160,territory:Infinity,reach:26,windup:500,cooldown:1350,damage:8,bodyRadius:8,loot:null},
});
export const surfaceLoot=enemy=>{const p=surfaceProfile(enemy.kind),loot=p.loot?{[p.loot]:1}:{};if(['shellback','roottrap'].includes(enemy.kind))loot.membrane=1;if(enemy.kind==='glider')loot.membrane=1;return loot;};
export const surfaceProfile=kind=>SURFACE_SPECIES[kind]??SURFACE_SPECIES.raider;
export const isRaidEnemy=enemy=>enemy.raid!==false;
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
export const SITE_NAMES={grove:'Споровая роща',basalt:'Базальтовый гребень',shard:'Кристальная россыпь',basin:'Тихая впадина',spire:'Стеклянные башни',marsh:'Пепельная трясина'};
const MAX_NATIVE=48,MAX_RAIDERS=8;
export const RAID_NAMES={probe:'Разведчики',swarm:'Быстрый рой',armor:'Бронированная стая',flank:'Два направления'};
export const TERRITORY_RECOVERY=5*60*1000;
const ACTIVATION_DISTANCE=420,REST_DISTANCE=520;
export function surfaceLocation(terrain,position){
  return terrain?.frontier?.sites.find(site=>distance(site,position)<site.radius+80)??null;
}
export function createSurfaceEcology(terrain,saved){
  if(terrain?.seed===null||terrain?.seed===undefined)return null; // original fixture world
  const r=randomSource(mixSeed(terrain.seed^0xa019f683));
  const groups=[
    {id:'inner:skitters',x:1792,y:1456,kinds:['skitter','skitter']},
    {id:'inner:watcher',x:720,y:1632,kinds:['shellback']},
    {id:'inner:bloom',x:416,y:448,kinds:['bloom','skitter']},
    {id:'inner:ridge',x:1376,y:288,kinds:['shellback']},
    ...(terrain.frontier?.sites??[]).map(site=>({...site,kinds:site.kind==='grove'?['bloom','skitter','skitter']:site.kind==='shard'?['shellback','skitter']:site.kind==='basalt'?['shellback','mimic']:site.kind==='spire'?['glider','glider','glider','shellback']:site.kind==='marsh'?['roottrap','bloom','glider','glider']:['bloom','bloom']})),
  ].map(g=>({...g,phase:r()*Math.PI*2}));
  const rest=Object.fromEntries(groups.map(g=>[g.id,clamp(Number(saved?.rest?.[g.id])||0,0,TERRITORY_RECOVERY)]));
  const sleeping=new Map((Array.isArray(saved?.sleeping)?saved.sleeping:[]).filter(e=>e&&typeof e.id==='string'&&SURFACE_SPECIES[e.kind]&&e.raid===false&&Number.isFinite(e.x)&&Number.isFinite(e.y)&&e.health>0).map(e=>[e.id,e]));
  return {seed:terrain.seed,groups,rest,sleeping,activated:new Set(saved?.activated??[]),raidClock:clamp(Number(saved?.raidClock)||0,0,180000),noise:clamp(Number(saved?.noise)||0,0,25),level:0,raidSignal:saved?.raidSignal??'probe',lastRaidKind:saved?.lastRaidKind??'probe'};
}
export function saveSurfaceEcology(ecology){return ecology?{activated:[...ecology.activated],rest:{...ecology.rest},sleeping:[...(ecology.sleeping?.values()??[])],raidClock:ecology.raidClock,noise:ecology.noise,raidSignal:ecology.raidSignal,lastRaidKind:ecology.lastRaidKind}:null;}
export function surfaceNoise(ecology,amount){if(ecology)ecology.noise=clamp(ecology.noise+amount,0,25);}
// On the spherical planet raids are a response to actual industrial exposure,
// not a tax on the count of defensive buildings. Idle generators remain local
// environmental noise, but a quiet camp cannot build an endless raid timer.
export function volumeIndustrialPressure(units,{haulActive=false}={}){
 const live=units.filter(u=>u.hp>0&&u.enabled!==false&&u.powered);let active=haulActive?1.15:0,belts=0;
 for(const u of live){
  if(u.kind==='drill'&&u.process&&totalCargo(u)===0)active+=1.2;
  else if(u.kind==='furnace'&&smeltingJob(u))active+=1.1;
  else if(u.kind==='synth'&&u.crystal>0&&u.metal>=2&&u.alloy<8)active+=1.15;
  else if(u.kind==='fabricator'&&u.resonite>0&&u.membrane>=2&&u.alloy>0)active+=1.1;
  else if(u.kind==='assembler'&&assemblyState(u).ready)active+=1.0;
  else if(u.kind==='feeder'&&totalCargo(u)>0)active+=.12;
  else if(u.kind==='belt'&&totalCargo(u)>0)belts++;
 }
 active+=Math.min(.8,belts*.035);
 const presence=Math.min(.7,live.filter(u=>u.kind==='machine').length*.2);
 return {active,presence};
}
export function baseThreat(units,noise=0,{volume=false,haulActive=false}={}){
  if(volume){const {active,presence}=volumeIndustrialPressure(units,{haulActive}),pressure=active+presence+Math.min(noise,15)*.15;return {pressure,activity:active,level:Math.min(5,Math.floor(pressure/2)),interval:Math.max(95000,210000-pressure*12000)};}

  const infrastructure=units.filter(u=>u.kind!=='belt'&&u.kind!=='crate'&&u.kind!=='relay');
  const powered=infrastructure.filter(u=>u.powered);
  // Early defenses still contribute a little presence, but mining/smelting
  // and high-energy processing are the main attractors. Starting stock is
  // a viable camp rather than an immediate near-max threat installation.
  const working=powered.reduce((n,u)=>n+(
    u.kind==='machine'?.75:
    u.kind==='drill'&&(volume?Boolean(u.process)&&totalCargo(u)===0:u.deposit?.reserve>0&&u.ore<8)?.95:
    u.kind==='furnace'&&smeltingJob(u)?.9:
    u.kind==='synth'&&u.crystal>0&&u.metal>=2&&u.alloy<8?1.15:
    u.kind==='fabricator'&&u.resonite>0&&u.membrane>=2&&u.alloy>0?.95:
    u.kind==='assembler'&&assemblyState(u).ready?1.05:
    u.kind==='freight'&&u.freightCount>0?.55:
    u.kind==='medbay'&&u.fiber>0?.3:
    u.kind==='repairbay'&&u.ore>0&&u.elapsed>0?.45:
    u.kind==='dampener'&&u.elapsed>0?.7:u.kind==='battery'&&u.elapsed<45000?.25:.12),0);
  const passive=Math.max(0,units.filter(u=>u.kind==='crate').length-1)*.12+units.filter(u=>u.kind==='belt').length*.04;
  const pressure=infrastructure.reduce((n,u)=>n+(u.kind==='turret'?.22:.42),0)+powered.reduce((n,u)=>n+(u.kind==='turret'?.12:.35),0)+working+passive+Math.min(noise,15)*.15;
  return {pressure,level:Math.min(5,Math.floor(pressure/2)),interval:Math.max(65000,185000-pressure*6500)};
}
function creature(kind,point,id,raid=false){
  const p=surfaceProfile(kind);
  return {id,kind,raid,x:point.x,y:point.y,homeX:point.x,homeY:point.y,health:p.health,maxHealth:p.health,
    dx:-1,dy:0,aimX:-1,aimY:0,moving:false,attackAt:0,windupStart:0,windupUntil:0,lastAttackAt:0,flashUntil:0,patrolStep:0};
}
export function restoreSurfaceEnemy(e){
  if(!e.kind)return {...e,raid:true,maxHealth:3,attackAt:0,windupUntil:0,windupStart:0,lastAttackAt:0,flashUntil:0};
  return {...creature(e.kind,e,e.id,e.raid),...e,moving:false,attackAt:0,windupUntil:0,windupStart:0,lastAttackAt:0,flashUntil:0};
}
export const persistedSurfaceEnemy=e=>Object.fromEntries(['id','kind','raid','x','y','homeX','homeY','health','maxHealth','dx','dy','aimX','aimY','patrolStep'].map(k=>[k,e[k]]));
// Only nearby native colonies are simulated. Retire a distant living
// creature with its exact HP and territory; wake that same creature on return
// rather than filling the global cap permanently or awarding free respawns.
export function reconcileSurfaceFauna(ecology,{enemies,players=[],units=[],props}){
 if(!ecology)return {sleep:[],awake:[]};ecology.sleeping??=new Map();
 const anchors=[...players,...units.map(u=>({x:u.x+u.w/2,y:u.y+u.h/2}))];
 const near=(e,d)=>anchors.some(p=>Math.hypot(p.x-e.x,p.y-e.y)<d||Math.hypot(p.x-(e.homeX??e.x),p.y-(e.homeY??e.y))<d);
 const sleep=enemies.filter(e=>!isRaidEnemy(e)&&!near(e,1500));
 for(const e of sleep)ecology.sleeping.set(e.id,persistedSurfaceEnemy(e));
 const awake=[],native=enemies.filter(e=>!isRaidEnemy(e)).length-sleep.length;
 for(const [id,saved] of ecology.sleeping){
  if(native+awake.length>=MAX_NATIVE||!near(saved,900))continue;
  const r=surfaceProfile(saved.kind).bodyRadius;let p={x:saved.x,y:saved.y};
  if(!canStand(p.x,p.y,props,r)){
   p=openPoint({x:saved.homeX,y:saved.homeY},saved.patrolStep*.619,16,props,[...enemies,...awake],32,players);
   if(!p)continue;
  }
  awake.push(restoreSurfaceEnemy({...saved,...p}));ecology.sleeping.delete(id);
 }
 return {sleep,awake};
}
function openPoint(anchor,angle,radius,props,others=[],minPlayerDistance=0,players=[]){
  // Deterministic retries around a nest or base. Never place inside a prop,
  // on another creature, or directly on a player.
  for(let n=0;n<36;n++){
    const a=angle+n*2.399963,reach=radius+Math.floor(n/6)*28;
    const p={x:Math.round(anchor.x+Math.cos(a)*reach),y:Math.round(anchor.y+Math.sin(a)*reach)};
    if(canStand(p.x,p.y,props,12)&&others.every(o=>distance(p,o)>28)&&players.every(o=>distance(p,o)>=minPlayerDistance))return p;
  }
  return null;
}
export function raidPlan(ecology,units,wave=0,manual=false){
 const threat=baseThreat(units,ecology?.noise??0);
 const kind=wave<2?'probe':['swarm','armor','flank'][(((Math.imul(ecology?.seed??0,31)>>>0)%3)+(wave%3))%3];
 const earlyCap=wave===0?(manual?3:2):wave===1?3:threat.level>=4?MAX_RAIDERS:5;
 const extra=wave>=3&&threat.level>=4?2:0;
 const count=clamp((manual?2:1)+Math.floor(threat.pressure/3)+Math.min(1,Math.floor(wave/3))+extra,1,earlyCap);
 return {kind,count,threat};
}
export function createRaid(ecology,{units,props,enemies,players=[],wave=0,manual=false}){
  if(!ecology||enemies.some(isRaidEnemy))return [];
  const core=units.find(u=>u.kind==='relay');if(!core)return [];
  const anchor={x:core.x+core.w/2,y:core.y+core.h/2},plan=raidPlan(ecology,units,wave,manual),{count,kind,threat}=plan;
  const r=randomSource(mixSeed(ecology.seed^Math.imul(wave+1,0x45d9f3b))),spawned=[];
  const heading=r()*Math.PI*2;
  for(let i=0;i<count;i++){
    const offset=kind==='flank'&&i%2?Math.PI*.83:0;
    const p=openPoint(anchor,heading+offset+(i-count/2)*.24,350+i*25,props,[...enemies,...spawned],145,players);
    if(!p)continue;
    const species=kind==='swarm'?(i%3===0?'raider':i%2===0?'glider':'skitter'):
      kind==='armor'?(i%2===0?'shellback':'raider'):
      kind==='flank'?(i%3===2?'glider':i%3===1?'skitter':'raider'):
      i>0&&threat.level>=3&&i%3===0?'shellback':i>0&&i%2===0?'skitter':'raider';
    spawned.push(creature(species,p,`raid:${wave+1}:${i}`,true));
  }
  if(spawned.length){ecology.raidClock=0;ecology.lastRaidKind=kind;}
  return spawned;
}
// Returns new entities, never mutates the caller's enemy array. The timer
// pauses without a core and while a raid is active; roaming does not block it.
export function advanceSurfaceEcology(ecology,{units,props,enemies,players=[],dt,hasCore,wave=0}){
  if(!ecology)return {spawned:[],raidStarted:false,level:0,nextWaveIn:Infinity};
  ecology.noise=Math.max(0,ecology.noise-dt*.000075);
  const {level,interval}=baseThreat(units,ecology.noise);ecology.level=level;ecology.raidSignal=raidPlan(ecology,units,wave,false).kind;
  const spawned=[];let natives=enemies.filter(e=>!isRaidEnemy(e)).length;
  const livingGroups=new Set([...enemies.filter(e=>!isRaidEnemy(e)).map(e=>String(e.id)),...(ecology.sleeping?.keys()??[])].map(id=>id.slice(0,id.lastIndexOf(':'))));
  for(const g of ecology.groups){
    // A cleared colony regrows only after the area has been left alone for
    // five minutes. It cannot pop back in while an explorer camps the site.
    if(ecology.activated.has(g.id)){
      const alive=livingGroups.has(g.id);
      if(alive||players.some(p=>distance(p,g)<REST_DISTANCE))ecology.rest[g.id]=0;
      else ecology.rest[g.id]=Math.min(TERRITORY_RECOVERY,(ecology.rest[g.id]??0)+dt);
      if(ecology.rest[g.id]<TERRITORY_RECOVERY)continue;
      ecology.activated.delete(g.id);ecology.rest[g.id]=0;
    }
    if(natives+g.kinds.length>MAX_NATIVE||!players.some(p=>distance(p,g)<ACTIVATION_DISTANCE+Math.min(90,ecology.noise*8)))continue;
    let placed=0;
    for(const [i,kind] of g.kinds.entries()){
      const p=openPoint(g,g.phase+i*2.1,42+i*28,props,[...enemies,...spawned],90,players);
      if(!p)continue;
      spawned.push(creature(kind,p,`${g.id}:${i}`,false));natives++;placed++;
    }
    if(placed)ecology.activated.add(g.id);
  }
  if(hasCore&&!enemies.some(isRaidEnemy))ecology.raidClock+=dt;
  let raidStarted=false;
  if(hasCore&&ecology.raidClock>=interval&&!enemies.some(isRaidEnemy)){
    const raid=createRaid(ecology,{units,props,enemies:[...enemies,...spawned],players,wave});
    if(raid.length){spawned.push(...raid);raidStarted=true;}
  }
  return {spawned,raidStarted,level,nextWaveIn:Math.max(0,interval-ecology.raidClock)};
}
function move(enemy,target,props,speed,dt,excluded,neighbors=[]){
  const dx=target.x-enemy.x,dy=target.y-enemy.y,d=Math.hypot(dx,dy);
  if(d<1||speed<=0)return false;
  const amount=Math.min(speed*Math.min(dt,100)/1000,d);
  const radius=surfaceProfile(enemy.kind).bodyRadius;
  const span=amount+radius+2,loX=enemy.x-span,loY=enemy.y-span,hiX=enemy.x+span,hiY=enemy.y+span;
  const relevant=filterPropsNear(props,loX,loY,hiX,hiY,p=>p!==excluded&&p.x<hiX&&p.x+p.w>loX&&p.y<hiY&&p.y+p.h>loY);
  const nearby=neighbors.filter(o=>o!==enemy&&Math.hypot(o.x-enemy.x,o.y-enemy.y)<radius+surfaceProfile(o.kind).bodyRadius+amount+10);
  for(const angle of [0,.5,-.5,1.05,-1.05,Math.PI/2,-Math.PI/2]){
    const vx=(dx*Math.cos(angle)-dy*Math.sin(angle))/d*amount,vy=(dx*Math.sin(angle)+dy*Math.cos(angle))/d*amount;
    if(!canStand(enemy.x+vx,enemy.y+vy,relevant,radius))continue;
    if(nearby.some(o=>{
      const min=.8*(radius+surfaceProfile(o.kind).bodyRadius),before=Math.hypot(o.x-enemy.x,o.y-enemy.y),after=Math.hypot(o.x-enemy.x-vx,o.y-enemy.y-vy);
      return after<min&&after<before;
    }))continue;
    enemy.x+=vx;enemy.y+=vy;enemy.dx=vx;enemy.dy=vy;return amount>.001;
  }
  return false;
}
function pursueRaid(enemy,target,point,props,profile,time,dt,neighbors){
 const distanceToTarget=target.prop?distanceToProp(enemy,target.prop):distance(enemy,target);
 let nav=enemy.route;
 if(!nav||distance(nav.target,target)>56||nav.kind!==(target.prop?.kind??'player'))nav=enemy.route={target:{x:target.x,y:target.y},kind:target.prop?.kind??'player',best:distanceToTarget,stalled:0,path:[],cursor:0,nextPlan:0};
 if(distanceToTarget<nav.best-1.4){nav.best=distanceToTarget;nav.stalled=0;}else nav.stalled+=dt;
 if(nav.cursor>=nav.path.length&&nav.stalled>=750&&time>=nav.nextPlan){
  nav.path=surfaceDetour(enemy,target,props,profile.bodyRadius,target.prop?profile.reach*.72:profile.reach*.9)??[];
  nav.cursor=0;nav.nextPlan=time+1800;
 }
 if(nav.cursor<nav.path.length){
  let waypoint=nav.path[nav.cursor];
  while(waypoint&&distance(waypoint,enemy)<7){nav.cursor++;waypoint=nav.path[nav.cursor];}
  if(waypoint){
   const moved=move(enemy,waypoint,props,profile.speed,dt,null,neighbors);
   if(!moved&&nav.stalled>2200&&time>=nav.nextPlan){nav.path=[];nav.cursor=0;nav.nextPlan=time+400;}
   return moved;
  }
 }
 return move(enemy,point,props,profile.speed,dt,target.prop,neighbors);
}
function buildingTarget(enemy,units,profile){
  let best=null;
  for(const prop of units){
    if(prop.kind==='belt')continue;
    const p={x:prop.x+prop.w/2,y:prop.y+prop.h/2,prop};
    const d=distance(enemy,p);
    if(!enemy.raid&&distance({x:enemy.homeX,y:enemy.homeY},p)>profile.territory+110)continue;
    if(!enemy.raid&&!prop.powered&&d>100)continue;
    if(!best||d<best.distance)best={...p,distance:d};
  }
  return best;
}
// A windup locks facing; a player can move away or sidestep the bite. A
// rooted bloom instead threatens a local radius and never slides around.
export function stepSurfaceEnemy(enemy,player,units,props,time,dt,neighbors=[]){
  const base=surfaceProfile(enemy.kind),factor=dampenerFactor(enemy,units),p=factor===1?base:{...base,speed:base.speed*factor},home={x:enemy.homeX,y:enemy.homeY};
  const near=player?distance(enemy,player):Infinity;
  const building=buildingTarget(enemy,units,p);
  const noisy=Boolean(player&&(player.mining||player.aimUntil>time));
  const targetsPlayer=Boolean(player&&near<p.aggro+(noisy?65:0)&&
    (enemy.raid||distance(home,player)<p.territory+p.aggro||enemy.kind==='bloom'));
  let target=targetsPlayer?player:building;
  if(!target&&enemy.raid&&player)target=player;
  const toPlayer=target===player&&Boolean(player),buildingProp=target?.prop;
  if(['bloom','roottrap'].includes(enemy.kind)&&target&&(toPlayer?near:distanceToProp(enemy,buildingProp))>p.reach+12)target=null;
  let moving=false,attack=null;
  const face=()=>{const dx=target.x-enemy.x,dy=target.y-enemy.y,d=Math.hypot(dx,dy)||1;enemy.dx=dx;enemy.dy=dy;return {x:dx/d,y:dy/d};};
  const reach=()=>buildingProp?distanceToProp(enemy,buildingProp)<=p.reach*.75:distance(enemy,target)<=p.reach;
  if(enemy.windupUntil){
    if(time>=enemy.windupUntil){
      enemy.windupUntil=0;enemy.windupStart=0;enemy.attackAt=time+p.cooldown;enemy.lastAttackAt=time;
      if(target&&reach()){
        const d=face();
        if((enemy.kind==='bloom'||d.x*enemy.aimX+d.y*enemy.aimY>(p.arc??.20))&&terrainLineClear(enemy,target,9,9))
          attack=toPlayer?{player:true,damage:p.damage}:{building:buildingProp,damage:p.damage};
      }
    }
  }else if(target){
    const d=face();
    // The light gliders scatter after a snap, rather than crowding into
    // the same stationary attack point. Their wings and flank handedness
    // create a group rhythm without changing the existing melee contract.
    if(enemy.kind==='glider'&&time<enemy.attackAt-p.cooldown*.42&&distance(enemy,target)<82){
      const sign=(Number(String(enemy.id).split(':').at(-1))||0)%2?1:-1;
      moving=move(enemy,{x:enemy.x-d.x*45-d.y*sign*60,y:enemy.y-d.y*45+d.x*sign*60},props,p.speed*.73,dt,null,neighbors);
      enemy.moving=moving;return {dx:enemy.dx,dy:enemy.dy,moving,attack:null};
    }
    if(reach()){
      if(time>=enemy.attackAt&&terrainLineClear(enemy,target,9,9)){
        enemy.aimX=d.x;enemy.aimY=d.y;enemy.windupStart=time;enemy.windupUntil=time+p.windup;
      }
    }else if(time>=enemy.attackAt-p.cooldown*.42){
      const within=buildingProp?distanceToProp(enemy,buildingProp):distance(enemy,target);
      const stop=buildingProp?p.reach*.7:p.reach*.9;
      if(within>stop){
        const point={x:enemy.x+d.x*Math.max(0,within-stop),y:enemy.y+d.y*Math.max(0,within-stop)};
        moving=enemy.raid?pursueRaid(enemy,target,point,props,p,time,dt,neighbors):move(enemy,point,props,p.speed,dt,buildingProp,neighbors);
      }
    }
  }else if(p.speed>0&&(!enemy.raid)&&enemy.kind!=='mimic'&&player&&near<420){
    const returning=distance(enemy,home)>p.territory*.61;
    if(!enemy.patrolGoal||distance(enemy,enemy.patrolGoal)<12||time>(enemy.patrolUntil??0)){
      const k=enemy.patrolStep++,angle=(k*2.399963+home.x*.016+home.y*.011),r=48+(k%4)*19;
      enemy.patrolGoal=returning?home:{x:home.x+Math.cos(angle)*r,y:home.y+Math.sin(angle)*r};enemy.patrolUntil=time+3000;
    }
    moving=move(enemy,enemy.patrolGoal,props,p.speed*.37,dt,null,neighbors);
  }
  enemy.moving=moving;
  return {dx:enemy.dx,dy:enemy.dy,moving,attack};
}
