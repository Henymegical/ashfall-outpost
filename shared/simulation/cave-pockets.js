import {mixSeed,randomSource} from './geography.js';

// A deliberately bounded form of excavation: a crystal-cemented plug closes
// an optional one-cell entrance. Removing it by ordinary F mining reveals a
// small chamber. It never rewires the main cave, room indices or boss sites.
export function appendSealedPockets(grid,rooms,seed,sector){
 if(seed===null||sector<2)return [];
 const rows=grid.length,cols=grid[0].length,r=randomSource(mixSeed(seed^Math.imul(sector,0x379b31a7))),candidates=[];
 for(let y=3;y<rows-3;y++)for(let x=3;x<cols-3;x++){
  if(grid[y][x]!=='.'||Math.hypot(x-rooms[0].x,y-rooms[0].y)<9||Math.hypot(x-rooms[2].x,y-rooms[2].y)<7)continue;
  for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
   const at=(u,v)=>({x:x+dx*u-dy*v,y:y+dy*u+dx*v});
   for(const length of [5,4]){
    const solid=[];
    for(let u=1;u<=length+1;u++)for(let v=-(u===1?1:2);v<=(u===1?1:2);v++)solid.push(at(u,v));
    if(!solid.every(p=>p.x>0&&p.x<cols-1&&p.y>0&&p.y<rows-1&&grid[p.y][p.x]==='#'))continue;
    const cells=[at(2,0)];for(let u=3;u<=length;u++)for(let v=-1;v<=1;v++)cells.push(at(u,v));
    const center=at(length-1,0),gate=at(1,0);
    // Stay outside every authored room ellipse and keep the original door
    // and sample candidates intact. The excavated branch has one entrance.
    if(cells.some(p=>rooms.some(room=>((p.x-room.x)/(room.rx+1))**2+((p.y-room.y)/(room.ry+1))**2<1)))continue;
    candidates.push({gate,cells,center,score:r()+length*.1-Math.hypot(x-rooms[0].x,y-rooms[0].y)*.007});break;
   }
  }
 }
 candidates.sort((a,b)=>b.score-a.score);const best=candidates[0];if(!best)return [];
 grid[best.gate.y][best.gate.x]='c';for(const p of best.cells)grid[p.y][p.x]='.';
 return [{id:'pocket-'+sector,gateId:best.gate.y*cols+best.gate.x,gate:{x:(best.gate.x+.5)*64,y:(best.gate.y+.5)*64},
  x:(best.center.x+.5)*64,y:(best.center.y+.5)*64,cells:best.cells.map(p=>p.y*cols+p.x)}];
}
