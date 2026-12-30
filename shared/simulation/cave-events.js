import {resources} from './inventory.js';
import {TILE,centerOf} from './cave-layout.js';
import {sampleSite} from './expedition.js';
import {shaftSite} from './cave-sector.js';
import {caveCreatureSpawns,isCaveBoss} from './cave-creatures.js';

export const ROOM_EVENT_RANGE=48;
export const TRIAL_RANGE=172,TRIAL_DURATION=12000,TRIAL_WINDUP=1250,TRIAL_PULSE_RADIUS=52,TRIAL_DAMAGE=19;
const TRIAL_CASTS=[1000,3800,6600,9400];
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const cache=new WeakMap();
const profiles=Object.freeze({
  pool:{name:'Живой источник',description:'однократное восстановление 35 HP',color:0x86deb9},
  clutch:{name:'Кокон колонии',description:'волокно, кристаллы и живой панцирь',color:0xe6a66f},
  seam:{name:'Резонансный карман',description:'редкие кристаллы и слитки',color:0xbca7ee},
  heart:{name:'Сердце логова',description:'резонансный сплав и ценные материалы',color:0xf0b77b},
  pocket:{name:'Запечатанный минерал',description:'сплав и кристаллы скрытой камеры',color:0xe5cc92},
  anomaly:{name:'Пульсирующая жила',description:'12 секунд уклоняйся от импульсов · награда сплав и кристаллы',color:0x9fe0d9},
});
export const roomEventProfile=event=>profiles[event?.kind];

// Keep geometry, historic vein/creature IDs and the main route intact. Sites
// are immutable per layout; progress is just a small per-floor set of IDs.
export function roomEventSites(layout){
 if(cache.has(layout))return cache.get(layout);
 const sector=layout.sector??1,spawns=caveCreatureSpawns(layout,sector),boss=spawns.find(isCaveBoss);
 const avoid=[layout.exit,sector===1?sampleSite(layout):null,shaftSite(layout)].filter(Boolean);
 const used=[],result=[];
 const richness=Math.min(6,sector);
 const rewardFor=kind=>kind==='clutch'?{fiber:3+richness,crystal:richness,membrane:richness+1}:kind==='seam'?{crystal:richness+1,metal:richness+1,...(richness>1?{resonite:richness-1}:{})}:kind==='heart'?{alloy:richness+1,membrane:2,...(richness>1?{resonite:richness-1}:{})}:kind==='anomaly'?{alloy:2,crystal:richness+2,resonite:richness}:null;
 const rooms=layout.rooms;
 const choose=(roomIndex,kind)=>{
  const room=rooms[roomIndex];if(!room||used.includes(roomIndex))return false;
  const guardians=['pool','anomaly'].includes(kind)?[]:spawns.filter(s=>s.room===roomIndex).map(s=>s.id);
  if(!['pool','anomaly'].includes(kind)&&!guardians.length)return false;
  const points=[];
  for(let dy=-room.ry;dy<=room.ry;dy++)for(let dx=-room.rx;dx<=room.rx;dx++){
   if((dx/(room.rx||1))**2+(dy/(room.ry||1))**2>1.05||layout.grid[room.y+dy]?.[room.x+dx]!=='.')continue;
   const p=centerOf(room.x+dx,room.y+dy);
   if(!layout.open(p.x,p.y,25)||avoid.some(a=>distance(a,p)<110)||result.some(a=>distance(a,p)<112)||spawns.some(a=>distance(a.home,p)<52))continue;
   let hot=false;
   for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++)if(layout.grid[room.y+dy+j]?.[room.x+dx+i]==='h'&&Math.hypot(i*TILE,j*TILE)<64)hot=true;
   if(hot)continue;
   points.push({...p,score:Math.hypot(dx,dy)+Math.abs(dx)*.02+Math.abs(dy)*.01});
  }
  points.sort((a,b)=>a.score-b.score||a.y-b.y||a.x-b.x);const p=points[0];if(!p)return false;
  const {name,description,color}=profiles[kind];
  result.push(Object.freeze({id:`room-${sector}-${roomIndex}`,room:roomIndex,kind,x:p.x,y:p.y,name,description,color,guardians:Object.freeze(guardians),reward:rewardFor(kind)}));used.push(roomIndex);return true;
 };
 // A safe resource decision early, two optional guarded discoveries, and a
 // distinct reward after the local boss. No mandatory doors or deadlocks.
 for(const i of [1,2,3,4,5])if(choose(i,'pool'))break;
 const candidates=spawns.filter(s=>!isCaveBoss(s)&&s.room>=2).map(s=>s.room);
 const select=(kind,roomKind)=>{
  const preferred=[...candidates.filter(i=>rooms[i]?.kind===roomKind),...candidates];
  for(const i of preferred)if(choose(i,kind))break;
 };
 select('clutch','nest');select('seam','vault');
 if(boss)choose(boss.room,'heart');
 if(sector>1){const eligible=rooms.map((r,i)=>({r,i})).filter(({i,r})=>i>=4&&i!==boss?.room&&!used.includes(i));eligible.sort((a,b)=>Number(b.r.kind==='rift')-Number(a.r.kind==='rift')||b.r.rx*b.r.ry-a.r.rx*a.r.ry||a.i-b.i);for(const {i} of eligible)if(choose(i,'anomaly'))break;}
 for(const pocket of layout.pockets??[]){const {name,description,color}=profiles.pocket;result.push(Object.freeze({id:pocket.id,room:null,kind:'pocket',x:pocket.x,y:pocket.y,name,description,color,gateId:pocket.gateId,guardians:Object.freeze([]),reward:{alloy:richness-1,crystal:richness+1,resonite:richness}}));}
 cache.set(layout,Object.freeze(result));return result;
}
export function pocketAccessible(layout,pocket,veins){
 if(!veins?.some(v=>v.id===pocket.gateId))return true;
 const cols=layout.grid[0].length;
 return pocket.cells.some(id=>[id-1,id+1,id-cols,id+cols].some(other=>layout.dug?.has(other)));
}
function gateOpened(layout,event,veins){
 const pocket=layout.pockets?.find(p=>p.gateId===event.gateId);
 return event.gateId===undefined||!pocket||pocketAccessible(layout,pocket,veins);
}
export function roomEvents(layout,claimed=new Set(),veins){
 return roomEventSites(layout).filter(e=>gateOpened(layout,e,veins)).map(site=>({...site,claimed:claimed.has(site.id)}));
}
export function nearbyRoomEvent(events,position){
 return events?.filter(e=>!e.claimed&&distance(e,position)<ROOM_EVENT_RANGE).sort((a,b)=>distance(a,position)-distance(b,position))[0]??null;
}
export function roomEventLocked(event,enemies){return event.guardians.some(id=>enemies?.some(e=>e.id===id&&e.hp>0));}
export function roomEventHint(event,enemies,health,trialState){
 if(!event||event.claimed)return '';
 if(event.kind==='anomaly'){if(trialState?.ready?.has(event.id))return 'T — забрать награду пульсирующей жилы';if(trialState?.active?.id===event.id)return `Испытание · ${Math.ceil((TRIAL_DURATION-trialState.active.elapsed)/1000)} с · уходи от импульсов, оставайся в камере`;return 'T — запустить испытание жилы · 12 с';}
 if(roomEventLocked(event,enemies))return `${event.name} · сначала победи защитников`;
 if(event.kind==='pool'&&health>=100)return `${event.name} · здоровье полное, можно оставить на обратный путь`;
 return `T — ${event.name} · ${event.description}`;
}
export function claimRoomEvent(layout,claimed,enemies,player,targetId,trialState,veins){
 if(player.zone!=='cave')return {error:'wrong-zone'};
 const site=roomEventSites(layout).find(e=>e.id===targetId);
 if(!site||distance(site,player)>=ROOM_EVENT_RANGE)return {error:'out-of-range'};
 if(!gateOpened(layout,site,veins))return {error:'room-event-guarded'};
 if(claimed.has(site.id))return {error:'room-event-used'};
 if(site.kind==='anomaly'&&!trialState?.ready?.has(site.id)){
  if(!trialState)return {error:'unavailable'};
  if(trialState.active)return {error:'trial-running'};
  trialState.active={id:site.id,elapsed:0,next:0,pulse:null};return {error:null,moved:0};
 }
 if(roomEventLocked(site,enemies))return {error:'room-event-guarded'};
 if(site.kind==='pool'){
  const moved=Math.min(35,100-player.health);if(moved<=0)return {error:'full'};
  player.health+=moved;claimed.add(site.id);return {error:null,moved};
 }
 if(!player.bag)return {error:'unavailable'};
 let moved=0;for(const [key,n] of Object.entries(site.reward)){player.bag[key]=(player.bag[key]??0)+n;moved+=n;}
 claimed.add(site.id);trialState?.ready?.delete(site.id);return {error:null,moved};
}
export function roomEventFeedback(event,result){
 if(result.error==='trial-running')return 'Испытание уже идёт — держись в камере';
 if(!result.error&&event.kind==='anomaly'&&result.moved===0)return 'Жила активирована. Уворачивайся от четырёх импульсов!';
 if(result.error==='room-event-guarded')return 'Сначала одолей защитников этой камеры';
 if(result.error==='room-event-used')return 'Эта находка уже исчерпана';
 if(result.error==='full')return 'Здоровье полное — источник сохранён';
 if(result.error)return 'Подойди к находке';
 return `${event.name} · ${event.kind==='pool'?`+${result.moved} HP`:Object.entries(event.reward).map(([k,n])=>`+${n} ${resources[k]??k}`).join(' · ')}`;
}

// An optional chamber's timed encounter. A telegraph locks on the nearest
// present explorer and never tracks afterwards. Leaving the room resets the
// unfinished trial; a completed reward is stored across visits/saves.
export function createRoomTrial(ready=[]){return {active:null,ready:new Set(ready)};}
export function trialSnapshot(state){return {active:state?.active??null,ready:[...(state?.ready??[])]};}
export function readTrialSnapshot(snapshot){return {active:snapshot?.active??null,ready:new Set(snapshot?.ready??[])};}
export function stepRoomTrial(layout,state,players,dt){
 const t=state?.active;if(!t)return null;
 const site=roomEventSites(layout).find(e=>e.id===t.id);if(!site){state.active=null;return null;}
 const nearby=players.filter(p=>p.health>0&&distance(p,site)<TRIAL_RANGE).sort((a,b)=>distance(site,a)-distance(site,b));
 if(!nearby.length){state.active=null;return null;}
 const old=t.elapsed;t.elapsed=Math.min(TRIAL_DURATION,t.elapsed+dt);let burst=null;
 if(t.pulse&&old<t.pulse.deadline&&t.elapsed>=t.pulse.deadline){burst={x:t.pulse.x,y:t.pulse.y,radius:TRIAL_PULSE_RADIUS,damage:TRIAL_DAMAGE,sourceId:t.id};t.pulse.flashUntil=t.elapsed+340;}
 if(t.next<TRIAL_CASTS.length&&t.elapsed>=TRIAL_CASTS[t.next]){const goal=nearby[0];t.pulse={x:goal.x,y:goal.y,deadline:t.elapsed+TRIAL_WINDUP,flashUntil:0};t.next++;}
 if(t.elapsed>=TRIAL_DURATION){state.ready.add(t.id);state.active=null;}return burst;
}
