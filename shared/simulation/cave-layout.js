import {appendExcavation} from './cave-excavation.js';
import {appendSealedPockets} from './cave-pockets.js';
import {createCaveRelief} from './cave-relief.js';
import {activeTerrain} from './terrain.js';
import {generateGrotto} from './grotto.js';
import { randomSource, RADIUS } from './world.js';

export const TILE = 64;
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

export function surveyCave(sector,seed=activeTerrain.seed){
  const {grid,rooms}=seed===null?legacyCave(sector):generateGrotto(seed,sector);
  // The return passage is the south wall of the starter grotto, not a prop
  // floating in its centre. Spawn remains one walkable tile inside the cave.
  const exitCol=rooms[0].x;let exitRow=rooms[0].y;
  while(grid[exitRow+1]?.[exitCol]&&grid[exitRow+1][exitCol]!=='#')exitRow++;
  grid[exitRow][exitCol]='e';
  const exit=centerOf(exitCol,exitRow),pockets=appendSealedPockets(grid,rooms,seed,sector),digSites=appendExcavation(grid,rooms,seed,sector),dug=new Set();
  function open(x,y,r=RADIUS) {
    for(let j=Math.floor((y-r)/TILE);j<=Math.floor((y+r)/TILE);j++)
      for(let i=Math.floor((x-r)/TILE);i<=Math.floor((x+r)/TILE);i++){
        const cell=grid[j]?.[i];
        if(cell&&(!['#','d'].includes(cell)||dug.has(j*grid[0].length+i)))continue;
        const dx=x-Math.max(i*TILE,Math.min(x,(i+1)*TILE));
        const dy=y-Math.max(j*TILE,Math.min(y,(j+1)*TILE));
        if(dx*dx+dy*dy<r*r)return false;
      }
    return true;
  }
  return { sector, grid, rooms, exit, open, pockets,digSites,dug, relief:createCaveRelief(grid,rooms,exit,seed,sector) };
}
