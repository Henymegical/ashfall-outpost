import {caveCreatureSpawns,isCaveBoss} from './cave-creatures.js';
import {centerOf,TILE} from './cave-layout.js';
import {sampleSite,technologyOpen} from './expedition.js';
export const MAX_CAVE_SECTOR=24;
export const PASSAGE_RANGE=55;
export const sectorOf=player=>player?.caveSector??1;
export const caveOf=(match,player)=>match.caves?.get(sectorOf(player))??match.cave;
export const crystalYield=sector=>Math.max(2,Math.min(4,1+sector));
// The first three strata retain their historic geometry. The deeper
// bands share the same world seed but different mineral and rock profiles.
export function caveStratum(sector){
 if(sector<=1)return {name:'Гроты разведки',tint:[0,0,0],background:'#100f18'};
 if(sector===2)return {name:'Медные разломы',tint:[12,3,-5],background:'#191018'};
 if(sector===3)return {name:'Бездна колоний',tint:[-5,-2,12],background:'#100e1e'};
 if(sector<=6)return {name:'Железистые пласты',tint:[16,1,-7],background:'#1c1016'};
 if(sector<=10)return {name:'Касситеритовый пояс',tint:[-5,7,9],background:'#10191e'};
 if(sector<=15)return {name:'Серные горизонты',tint:[12,10,-8],background:'#1a1910'};
 if(sector<=20)return {name:'Графитовые недра',tint:[-8,-4,4],background:'#0f1019'};
 return {name:'Метаморфическая толща',tint:[4,-4,13],background:'#181020'};
}
export const sectorTitle=sector=>caveStratum(sector).name;
export const shaftDiscovered=(layout,site=shaftSite(layout))=>Boolean(site&&(site.gateId===undefined||layout.dug?.has(site.gateId)));
const shafts=new WeakMap();
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
// A shaft sits on natural ground within a remote chamber, never on a vein,
// vent, entrance, or the first valuable sample. Choose by actual graph distance.
export function shaftSite(layout){
 if(layout.passage||layout.sector>=MAX_CAVE_SECTOR)return null;
 if(shafts.has(layout))return shafts.get(layout);
 const {grid,rooms,exit}=layout,ex=Math.floor(exit.x/TILE),ey=Math.floor(exit.y/TILE);
 const queue=[[ex,ey,0]],seen=new Set([ex+','+ey]),sample=sampleSite(layout),candidates=[];
 const warden=caveCreatureSpawns(layout,layout.sector).find(isCaveBoss)?.home;
 for(let i=0;i<queue.length;i++){
  const [x,y,d]=queue[i],p=centerOf(x,y);
  if(d>=5&&grid[y][x]==='.'&&layout.open(p.x,p.y,25)&&(!sample||distance(sample,p)>TILE*2)&&(!warden||distance(warden,p)>TILE*1.25)&&rooms.slice(2).some(r=>Math.hypot((x-r.x)/r.rx,(y-r.y)/r.ry)<.85))candidates.push({...p,id:y*grid[y].length+x,d});
  for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
   const a=x+dx,b=y+dy,k=a+','+b;if(seen.has(k)||!grid[b]?.[a]||['#','d'].includes(grid[b][a]))continue;
   seen.add(k);queue.push([a,b,d+1]);
  }
 }
 candidates.sort((a,b)=>b.d-a.d||a.id-b.id);
 // Some deeper descents are genuinely buried behind mineable host rock.
 // The gate is one full cell at the mouth of an existing geological lead;
 // discovery is persisted by the ordinary excavation IDs. It never changes
 // the shaft's identity after mining or after a save/reconnect.
 let site=candidates[0]??null;
 if(layout.seed!==null&&layout.sector>=4&&layout.sector%2===0){
  const cols=grid[0].length,buried=[];
  for(const deposit of layout.digSites??[]){
   const gateId=deposit.ids[0],x=gateId%cols,y=Math.floor(gateId/cols),p=centerOf(x,y);
   if(grid[y]?.[x]!=='d'||distance(p,exit)<TILE*7||warden&&distance(p,warden)<TILE*2)continue;
   if(![[1,0],[-1,0],[0,1],[0,-1]].some(([dx,dy])=>seen.has((x+dx)+','+(y+dy))&&grid[y+dy]?.[x+dx]==='.'))continue;
   buried.push({...p,id:gateId,gateId,d:Math.round(distance(p,exit)/TILE)});
  }
  buried.sort((a,b)=>b.d-a.d||a.id-b.id);
  if(buried.length)site=buried[0];
 }shafts.set(layout,site);return site;
}
export function chooseCavePassage(layout,position,state){
 if(distance(position,layout.exit)<PASSAGE_RANGE)return layout.sector>1?'ascend':'surface';
 const shaft=shaftSite(layout);
 if(shaftDiscovered(layout,shaft)&&distance(shaft,position)<PASSAGE_RANGE)return technologyOpen(state)?'descend':'locked';
 return null;
}
// All arrivals use actual walkable terrain and nearby positions; do not copy
// the entrance of another seed or allow the previous level's player to block it.
export function caveArrival(layout,fromDepth=false,occupied=[],canStand=(x,y)=>layout.open(x,y)){
 const p=fromDepth?shaftSite(layout):{x:layout.exit.x,y:layout.exit.y-TILE};
 const anchor=p??{x:layout.exit.x,y:layout.exit.y-TILE};
 for(const [dx,dy] of [[0,0],[24,0],[-24,0],[0,-24],[0,24],[24,24],[-24,24],[24,-24],[-24,-24]]){
  const q={x:anchor.x+dx,y:anchor.y+dy};if(canStand(q.x,q.y)&&occupied.every(o=>distance(q,o)>20))return q;
 }
 return anchor;
}
