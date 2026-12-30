import {MATERIALS} from './materials.js';
import {recordFreightArrival} from './ground-research.js';
const TILE=64;
export const FREIGHT_BATCH=8,FREIGHT_RANGE=64,FREIGHT_MOUTH_RANGE=256;
export const freightResources=Object.freeze(['ore','stone','crystal','fiber','resonite','membrane','hematite','cuprite','cassiterite','sulfur']);
export function freightBlocksEntrance(x,y,w,h,mouth){
 const lane={x:mouth.x-16,y:mouth.y,w:mouth.w+32,h:mouth.h+104};
 return x<lane.x+lane.w&&x+w>lane.x&&y<lane.y+lane.h&&y+h>lane.y;
}
export const FREIGHT_REACH=Object.freeze([1,4,12,24]);
export const FREIGHT_UPGRADES=Object.freeze([
 {name:'Грузовая линия первых пластов',cost:{mechanism:2,wire:2,cell:1}},
 {name:'Глубинный узел передачи',cost:{mechanism:3,circuit:2,cell:2,matrix:2}},
 {name:'Магистраль недр',cost:{mechanism:4,circuit:4,cell:3,matrix:4}},
]);
export const freightReach=station=>FREIGHT_REACH[Math.max(0,Math.min(3,station?.freightLevel??0))]??1;
export const freightDuration=depth=>4500+Math.max(1,Math.min(24,depth))*1600;
export const freightUpgradeRecipe=station=>FREIGHT_UPGRADES[station?.freightLevel??0]??null;
export const freightStation=units=>units.find(p=>p.kind==='freight'&&p.hp>0)??null;
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const siteCache=new WeakMap();
// Landing is on ordinary floor close to the warm ascending passage. This is
// the installed lift's receiving pad, not a blocking wall or free loot tile.
export function caveFreightSite(layout){
 if(siteCache.has(layout))return siteCache.get(layout);
 const {grid,exit}=layout,ex=Math.floor(exit.x/TILE),ey=Math.floor(exit.y/TILE),candidates=[];
 for(let y=Math.max(1,ey-4);y<=Math.min(grid.length-2,ey+4);y++)for(let x=Math.max(1,ex-4);x<=Math.min(grid[0].length-2,ex+4);x++){
  const p={x:(x+.5)*TILE,y:(y+.5)*TILE},d=distance(p,exit);
  if(grid[y][x]!=='.'||d<64||d>200||!layout.nativeOpen(p.x,p.y,25))continue;
  // Prefer one of the side alcoves, leaving the central arrival lane clear.
  if(Math.abs(x-ex)<1&&Math.abs(y-ey)<2)continue;
  const score=Math.abs(d-105)+(x===ex?26:0);
  candidates.push({...p,score,id:y*grid[y].length+x});
 }
 candidates.sort((a,b)=>a.score-b.score||a.id-b.id);
 const site=candidates[0]??{x:exit.x,y:exit.y-TILE,id:(ey-1)*grid[0].length+ex};
 siteCache.set(layout,site);return site;
}
export function loadFreight(station,player,layout,resource,quantity,automatic=false){
 if(!station||station.kind!=='freight'||station.hp<=0)return {error:'no-target'};
 if(player.zone!=='cave'||distance(player,caveFreightSite(layout))>FREIGHT_RANGE)return {error:'out-of-range'};
 if(layout.sector>freightReach(station))return {error:'freight-depth'};
 if(!station.powered)return {error:'no-power'};
 if(station.freightCount>0)return {error:'freight-busy'};
 if(!freightResources.includes(resource)||!Number.isSafeInteger(quantity)||quantity<1||quantity>FREIGHT_BATCH)return {error:'unavailable'};
 if((player.bag?.[resource]??0)<quantity)return {error:'materials'};
 if((station[resource]??0)+quantity>FREIGHT_BATCH)return {error:'freight-full'};
 // Cargo leaves the personal bag exactly once and travels in the shared
 // station. It is not available on the other end until the lift arrives.
 player.bag[resource]-=quantity;station.freightDepth=layout.sector;station.freightCount=quantity;station.freightAutomatic=automatic===true;station.process=resource;station.elapsed=0;station.pulse=6;
 return {error:null,moved:quantity};
}
export function advanceFreight(station,dt,research=null){
 if(station.kind!=='freight'||!station.powered||station.freightCount<1)return false;
 const key=station.process,duration=freightDuration(station.freightDepth);
 station.elapsed=Math.min(duration,(station.elapsed??0)+dt);
 if(station.elapsed<duration||!freightResources.includes(key)||(station[key]??0)+station.freightCount>FREIGHT_BATCH)return false;
 recordFreightArrival(research,station.freightDepth,station.freightCount,station.freightAutomatic);
 station[key]=(station[key]??0)+station.freightCount;station.freightCount=0;station.freightAutomatic=false;station.freightDepth=0;station.process='';station.elapsed=0;station.pulse=6;return true;
}
export function upgradeFreight(station,player){
 if(!station||station.kind!=='freight')return {error:'no-target'};
 const dx=Math.max(0,station.x-player.x,player.x-station.x-station.w),dy=Math.max(0,station.y-player.y,player.y-station.y-station.h);
 if(player.zone&&player.zone!=='surface'||Math.hypot(dx,dy)>112)return {error:'out-of-range'};
 if(!station.powered)return {error:'no-power'};
 if(station.freightCount>0)return {error:'freight-busy'};
 const recipe=freightUpgradeRecipe(station);if(!recipe)return {error:'full'};
 if(Object.entries(recipe.cost).some(([k,n])=>(player.bag?.[k]??0)<n))return {error:'materials'};
 for(const [k,n] of Object.entries(recipe.cost))player.bag[k]-=n;
 station.freightLevel=(station.freightLevel??0)+1;station.pulse=6;return {error:null,moved:freightReach(station)};
}
export const freightCargoDescription=station=>station?.freightCount>0?MATERIALS[station.process]?.short+' ×'+station.freightCount+' · глубина '+station.freightDepth:'Готов к загрузке из пещеры';
