import {caveCreatureSpawns,isCaveBoss} from './cave-creatures.js';
import {centerOf,TILE} from './cave-layout.js';
import {sampleSite,technologyOpen} from './expedition.js';
export const MAX_CAVE_SECTOR=3;
export const PASSAGE_RANGE=55;
export const sectorOf=player=>player?.caveSector??1;
export const caveOf=(match,player)=>match.caves?.get(sectorOf(player))??match.cave;
export const crystalYield=sector=>Math.max(2,Math.min(4,1+sector));
export const sectorTitle=sector=>['','Гроты разведки','Янтарные разломы','Бездна колоний'][sector]??'Глубокие гроты';
const shafts=new WeakMap();
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
// A shaft sits on natural ground within a remote chamber, never on a vein,
// vent, entrance, or the first valuable sample. Choose by actual graph distance.
export function shaftSite(layout){
 if(layout.sector>=MAX_CAVE_SECTOR)return null;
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
 const site=candidates[0]??null;shafts.set(layout,site);return site;
}
export function chooseCavePassage(layout,position,state){
 if(distance(position,layout.exit)<PASSAGE_RANGE)return layout.sector>1?'ascend':'surface';
 const shaft=shaftSite(layout);
 if(shaft&&distance(shaft,position)<PASSAGE_RANGE)return technologyOpen(state)?'descend':'locked';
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
