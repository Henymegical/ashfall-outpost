import {annexProfile} from './cave-annexes.js';
import {TILE as cellSize,centerOf as center} from './cave-layout.js';

// Cave fauna use one deterministic catalogue in the simulation and the painter.
// IDs remain room indices: existing saves keep their depleted veins and kills.
const kinds={
  lamellid:{name:'Пластинник',hp:2,radius:8,hitRadius:11,patrol:28,chase:0,speed:32,passive:true,territory:90},
  runner:{name:'Резец',hp:3,radius:10,hitRadius:14,patrol:48,chase:92,range:104,chargeWindup:520,chargeTime:280,chargeSpeed:345,chargeDamage:17,recover:950,coast:180},
  spitter:{name:'Нектарник',hp:3,radius:10,hitRadius:15,patrol:36,chase:0,range:290,sporeWindup:850,sporeRecover:2100,sporeDamage:13,shotHeight:10},
  skitter:{name:'Скользень',hp:2,radius:9,hitRadius:12,patrol:45,chase:115,range:90,chargeWindup:690,chargeTime:200,chargeSpeed:390,chargeDamage:13,recover:1450,coast:120},
  bell:{name:'Гулун',hp:4,radius:12,hitRadius:17,patrol:34,chase:64,pulseRadius:76,pulseWindup:1060,pulseDamage:16,pulseRecover:1550},
  spindle:{name:'Сейсмопряд',hp:4,radius:12,hitRadius:17,patrol:28,chase:0,range:225,pulseRadius:58,pulseWindup:1360,pulseDamage:18,pulseRecover:2200},
  warden:{name:'Хранитель жил',boss:true,hp:14,radius:18,hitRadius:22,patrol:31,chase:63,pulseRadius:112,pulseWindup:1320,pulseDamage:24,pulseRecover:1480,range:300,sporeWindup:1200,sporeRecover:1900,sporeDamage:15,shotHeight:22,reward:4},
  burrower:{name:'Сланцевый ныряльщик',hp:5,radius:12,hitRadius:16,patrol:36,chase:66,range:178,chargeWindup:850,chargeTime:620,chargeSpeed:245,chargeDamage:0,pulseRadius:46,pulseDamage:17,pulseRecover:1540,recover:1650},
  prism:{name:'Огранник глубин',boss:true,hp:22,radius:19,hitRadius:24,patrol:28,chase:42,range:310,sporeWindup:1430,sporeRecover:1920,sporeDamage:14,shotHeight:23,pulseRadius:66,pulseWindup:1120,pulseDamage:21,pulseRecover:1620,reward:7},
  crusher:{name:'Крушитель колонии',boss:true,hp:20,radius:22,hitRadius:28,patrol:29,chase:72,range:216,chargeWindup:1080,chargeTime:520,chargeSpeed:365,chargeDamage:25,contactRadius:34,recover:1900,wallRecover:2350,expose:1380,wallExpose:1840,pulseRadius:78,pulseWindup:940,pulseDamage:19,pulseRecover:1430,reward:6},
};
export const CAVE_CREATURES=Object.freeze(Object.fromEntries(Object.entries(kinds).map(([id,p])=>[id,Object.freeze(p)])));
export function caveCreatureSpecies(id){
  if(id===3||id===6)return 'spitter';
  if(id===4)return 'skitter';
  if(id===5)return 'bell';
  return ['runner','spitter','skitter','bell'][Math.max(0,id-2)%4];
}
export function caveCreatureProfile(creature){return CAVE_CREATURES[creature?.species??caveCreatureSpecies(creature?.id??2)]??CAVE_CREATURES.runner;}
export const caveCreatureMembrane=creature=>['spitter','skitter','bell','spindle','burrower','lamellid'].includes(creature.species)?1:isCaveBoss(creature)?2:0;
export const prismRingAngles=(count=8,offset=0)=>Array.from({length:count},(_,i)=>offset+i*2*Math.PI/count);
export const caveCreatureReward=creature=>creature?.reward??caveCreatureProfile(creature).reward??0;
export const isCaveBoss=creature=>Boolean(caveCreatureProfile(creature).boss);
export const caveCreatureFury=creature=>isCaveBoss(creature)&&creature.hp<=(creature.maxHp??caveCreatureProfile(creature).hp)/2;
export const caveCreatureExposed=(creature,clock)=>['crusher','prism'].includes(creature?.species)&&Number.isFinite(clock)&&(creature.exposedUntil??0)>clock;
// Resolve the timing at the shot release in both solo and authoritative coop.
export const caveCreatureShotDamage=(creature,clock)=>caveCreatureExposed(creature,clock)?2:1;

// The boss always lives in one of the late rooms, chosen by shortest walking
// path distance, not just Euclidean proximity; the first four encounters stay
// gentle and predictable. The room geometry/vein IDs are not touched.
function distances(layout){
  const {grid,exit}=layout,cols=grid[0].length;
  const start=[Math.floor(exit.x/cellSize),Math.floor(exit.y/cellSize)];
  const key=(x,y)=>y*cols+x,result=new Map([[key(...start),0]]),queue=[start];
  for(let i=0;i<queue.length;i++){
    const [x,y]=queue[i],d=result.get(key(x,y));
    for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
      const a=x+dx,b=y+dy,k=key(a,b);
      if(!grid[b]?.[a]||['#','d'].includes(grid[b][a])||result.has(k))continue;
      result.set(k,d+1);queue.push([a,b]);
    }
  }
  return (x,y)=>result.get(key(x,y))??-1;
}
function site(layout,room,profile,occupied,arena=false){
  const grid=layout.grid,home=center(room.x-1,room.y),candidates=[];
  const clear=p=>{
    if(!(layout.nativeOpen??layout.open)(p.x,p.y,profile.radius))return false;
    if(occupied.some(o=>Math.hypot(p.x-o.x,p.y-o.y)<profile.radius+o.radius+12))return false;
    for(let j=Math.floor((p.y-64)/64);j<=Math.floor((p.y+64)/64);j++)for(let i=Math.floor((p.x-64)/64);i<=Math.floor((p.x+64)/64);i++){
      if(!['h','c'].includes(grid[j]?.[i]))continue;
      const v=center(i,j),dx=p.x-v.x,dy=p.y-v.y;
      if(grid[j][i]==='h'&&Math.hypot(dx,dy)<42+profile.radius)return false;
      if(grid[j][i]==='c'&&Math.hypot(Math.max(0,Math.abs(dx)-16),Math.max(0,Math.abs(dy)-16))<profile.radius)return false;
    }
    return true;
  };
  if(!arena&&clear(home))return home;
  for(let j=-Math.max(room.ry-1,1);j<=Math.max(room.ry-1,1);j++)
    for(let i=-Math.max(room.rx-1,1);i<=Math.max(room.rx-1,1);i++){
      const p=center(room.x+i,room.y+j);if(!clear(p))continue;
      let reach=0;
      if(arena)for(let a=0;a<8;a++){
        const dx=Math.cos(a*Math.PI/4),dy=Math.sin(a*Math.PI/4);
        for(let r=24;r<=profile.pulseRadius+24;r+=16){if(!(layout.nativeOpen??layout.open)(p.x+dx*r,p.y+dy*r,10))break;reach++;}
      }
      candidates.push({...p,score:reach*1000-Math.hypot(i,j)*64-((Math.abs(i)+Math.abs(j))*.01)});
    }
  candidates.sort((a,b)=>b.score-a.score);
  return candidates.length?{x:candidates[0].x,y:candidates[0].y}:null;
}
const chamberSpecies=Object.freeze({gallery:'runner',rift:'spitter',vault:'bell',nest:'skitter'});
export function caveCreatureSpawns(layout,sector=layout.sector??1){
  const path=distances(layout),eligible=layout.rooms.map((room,id)=>({room,id,path:path(room.x,room.y)})).filter(r=>r.id>=6&&r.path>=0);
  eligible.sort((a,b)=>b.path-a.path||b.room.rx*b.room.ry-a.room.rx*a.room.ry||a.id-b.id);
  // Preserve the historic Warden room index at every depth. The last floor's
  // new boss gets a legal larger emplacement within precisely that chamber,
  // keeping old room-index kill saves and all layout/vein IDs intact.
  const oldBoss=eligible.map(r=>({...r,home:site(layout,r.room,CAVE_CREATURES.warden,[],true)})).find(r=>r.home);
  const bossSpecies=sector<3?'warden':sector===3||sector%3===0?'crusher':'prism',bossProfile=CAVE_CREATURES[bossSpecies];
  let boss=oldBoss&&{...oldBoss,home:bossSpecies==='warden'?oldBoss.home:site(layout,oldBoss.room,bossProfile,[],true)};
  if(sector>=4&&!boss?.home)boss=eligible.map(r=>({...r,home:site(layout,r.room,bossProfile,[],true)})).find(r=>r.home);
  const result=[],occupied=boss?.home?[{...boss.home,radius:bossProfile.radius}]:[];
  for(const [id,room] of layout.rooms.entries()){
    if(id<2)continue;
    const species=id===boss?.id?bossSpecies:sector>=4&&id>=4&&(room.kind==='rift'||room.kind==='gallery')&&id%2===0?'burrower':sector>1&&id>=6&&chamberSpecies[room.kind]?chamberSpecies[room.kind]:caveCreatureSpecies(id),profile=CAVE_CREATURES[species];
    const home=id===boss?.id?boss.home:site(layout,room,profile,occupied);
    // Never spawn an inaccessible hostile or overwrite a natural obstacle.
    if(!home)continue;
    if(id!==boss?.id)occupied.push({...home,radius:profile.radius});
    result.push({id,species,home,room:id,sector});
  }
  // Deep nests have a small pack, and mineral vaults have a ranged
  // ground-caster. Preserve every original room-index ID and spawn; new
  // companion IDs occupy an independent deterministic range.
  if(sector>1){
    for(const kind of ['nest','vault']){
      const available=layout.rooms.map((room,id)=>({room,id,path:path(room.x,room.y)})).filter(r=>r.id>=4&&r.id!==boss?.id&&r.room.kind===kind&&result.some(s=>s.id===r.id));
      available.sort((a,b)=>a.path-b.path||a.id-b.id);
      for(const {room,id} of available){
        const species=kind==='vault'?'spindle':sector>=4?'burrower':'skitter',profile=CAVE_CREATURES[species],home=site(layout,room,profile,occupied);
        if(!home)continue;
        occupied.push({...home,radius:profile.radius});result.push({id:100+id,species,home,room:id,sector});break;
      }
    }
  }
  // Optional deep envelope habitats have separate stable IDs. Their native
  // inhabitants stay behind the solid gate until excavation; original room
  // encounters and boss/shaft selection are untouched.
  for(const [index,annex] of (layout.annexes??[]).entries()){
    const species=annexProfile(annex.kind).creature,profile=CAVE_CREATURES[species],home=site(layout,annex.room,profile,occupied);
    if(!home)continue;
    occupied.push({...home,radius:profile.radius});result.push({id:200+index,species,home,room:layout.rooms.length+index,sector});
  }
  return result;
}
export function caveCreatureStatus(enemies,position,clock){
  const boss=enemies.find(e=>isCaveBoss(e)&&Math.hypot(e.x-position.x,e.y-position.y)<350);
  if(boss){const profile=caveCreatureProfile(boss),state=caveCreatureExposed(boss,clock)?(boss.species==='prism'?' · ЯДРО ОТКРЫТО':' · ПАНЦИРЬ ОТКРЫТ'):caveCreatureFury(boss)?' · ЯРОСТЬ':'';
    return `${profile.name} · ${Math.max(0,boss.hp)} / ${boss.maxHp??profile.hp}${state}`;
  }
  let nearest=null,range=145;
  for(const enemy of enemies){const d=Math.hypot(enemy.x-position.x,enemy.y-position.y);if(d<range){nearest=enemy;range=d;}}
  if(!nearest)return '';
  const profile=caveCreatureProfile(nearest);return `${profile.name} · ${Math.max(0,nearest.hp)} / ${nearest.maxHp??profile.hp}`;
}
