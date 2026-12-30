import {appendCaveAnnexes} from './cave-annexes.js';
import {appendExcavation} from './cave-excavation.js';
import {appendSealedPockets} from './cave-pockets.js';
import {createCaveRelief} from './cave-relief.js';
import {activeTerrain} from './terrain.js';
import {generateGrotto} from './grotto.js';
import { randomSource, RADIUS } from './world.js';

export const TILE = 64;
export const CAVE_PADDING=5,CAVE_GEOMETRY_VERSION=2,LEGACY_CAVE_COLS=36,LEGACY_CAVE_ROWS=28;
export const remapLegacyCaveId=(id,padding=CAVE_PADDING)=>Number.isInteger(id)&&id>=0&&id<LEGACY_CAVE_COLS*LEGACY_CAVE_ROWS?(Math.floor(id/LEGACY_CAVE_COLS)+padding)*(LEGACY_CAVE_COLS+2*padding)+id%LEGACY_CAVE_COLS+padding:null;
export const centerOf = (col, row) => ({ x: (col + .5) * TILE, y: (row + .5) * TILE });

function legacyCave(sector) {
  const random = randomSource(5409 + sector * 823);
  const grid = Array.from({ length: 28 }, () => Array(36).fill('#'));
  const rooms = [[4,22],[10,17],[7,8],[18,10],[21,20],[30,13],[29,5]].map(([x,y], i) => ({
    x: x + (i ? Math.floor(random()*3)-1 : 0), y: y + (i ? Math.floor(random()*3)-1 : 0),
    rx: 3 + Math.floor(random()*2), ry: 2 + Math.floor(random()*2),
  }));
  function carve(x,y) { if(grid[y]?.[x] === '#') grid[y][x]='.'; }
  for(const [a,b] of [[0,1],[1,2],[2,3],[1,4],[4,5],[3,5],[5,6]]) {
    let {x,y}=rooms[a];
    const end=rooms[b];
    while(x!==end.x || y!==end.y) {
      carve(x,y); carve(x+1,y); carve(x,y-1);
      if(x!==end.x && (y===end.y || random()<.55)) x+=Math.sign(end.x-x);
      else y+=Math.sign(end.y-y);
    }
  }
  for(const {x,y,rx,ry} of rooms) {
    for(let j=-ry;j<=ry;j++) for(let i=-rx;i<=rx;i++)
      if(i*i/(rx*rx)+j*j/(ry*ry)<1.12) carve(x+i,y+j);
  }
  rooms.forEach(({x,y},i)=>{
    grid[y][x]=['.','c','.','h','.','h','.'][i];
    if(i>1) grid[y+1][x+1]='c';
  });
  return {grid,rooms};
}

export function surveyCave(sector,seed=activeTerrain.seed,{annexes:expand=true}={}){
  let {grid,rooms}=seed===null?legacyCave(sector):generateGrotto(seed,sector);
  // The return passage is the south wall of the starter grotto, not a prop
  // floating in its centre. Spawn remains one walkable tile inside the cave.
  const exitCol=rooms[0].x;let exitRow=rooms[0].y;
  while(grid[exitRow+1]?.[exitCol]&&grid[exitRow+1][exitCol]!=='#')exitRow++;
  grid[exitRow][exitCol]='e';
  let exit=centerOf(exitCol,exitRow),pockets=appendSealedPockets(grid,rooms,seed,sector),digSites=appendExcavation(grid,rooms,seed,sector);
  const padding=seed===null?0:CAVE_PADDING,dug=new Set();
  if(padding){
    const original=grid,oldCols=original[0].length,cols=oldCols+padding*2,rows=original.length+padding*2;
    const remap=id=>(Math.floor(id/oldCols)+padding)*cols+id%oldCols+padding;
    const point=p=>({...p,x:p.x+padding*TILE,y:p.y+padding*TILE});
    grid=Array.from({length:rows},()=>Array(cols).fill('#'));
    for(let y=0;y<original.length;y++)for(let x=0;x<oldCols;x++)grid[y+padding][x+padding]=original[y][x];
    rooms=rooms.map(r=>({...r,x:r.x+padding,y:r.y+padding}));exit=point(exit);
    pockets=pockets.map(p=>({...point(p),gate:point(p.gate),gateId:remap(p.gateId),cells:p.cells.map(remap)}));
    digSites=digSites.map(p=>({...p,x:p.x+padding,y:p.y+padding,ids:p.ids.map(remap)}));
  }
  const annexes=expand?appendCaveAnnexes(grid,padding,seed,sector,exit):[];
  function open(x,y,r=RADIUS,allowDug=true) {
    for(let j=Math.floor((y-r)/TILE);j<=Math.floor((y+r)/TILE);j++)
      for(let i=Math.floor((x-r)/TILE);i<=Math.floor((x+r)/TILE);i++){
        const cell=grid[j]?.[i];
        if(cell&&(!['#','d'].includes(cell)||allowDug&&dug.has(j*grid[0].length+i)))continue;
        const dx=x-Math.max(i*TILE,Math.min(x,(i+1)*TILE));
        const dy=y-Math.max(j*TILE,Math.min(y,(j+1)*TILE));
        if(dx*dx+dy*dy<r*r)return false;
      }
    return true;
  }
  return { sector, seed, padding,geometryVersion:padding?CAVE_GEOMETRY_VERSION:1,grid, rooms, exit, open,nativeOpen:(x,y,r=RADIUS)=>open(x,y,r,false), pockets,digSites,annexes,dug, relief:createCaveRelief(grid,rooms,exit,seed,sector) };
}
