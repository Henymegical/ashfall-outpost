import {randomSource} from '../shared/simulation/geography.js';
import {annexVisible} from '../shared/simulation/cave-annexes.js';
import {caveGarden} from './cave-garden.js';
const NEAR=720,RETIRE=1050,MAX=112,MAX_ATTEMPTS=900,BUDGET=24;
export function caveGardenCandidates(layout){
 const cells=[],cols=layout.grid[0].length;
 for(const [j,row] of layout.grid.entries())for(let i=0;i<row.length;i++)if(row[i]==='.'){
  const id=j*cols+i;cells.push({id,x:(i+.5)*64,y:(j+.5)*64,seed:Math.imul(id+17,139)^Math.imul(layout.sector??1,0x6213d95a)^(layout.seed??5409)});
 }
 return cells;
}
export function createCaveGardenStream(scene){
 const cells=caveGardenCandidates(scene.layout);scene.caveGardenStream={layout:scene.layout,cells,byId:new Map(cells.map(c=>[c.id,c])),active:new Map(),attempted:0,created:0,retired:0};
 return scene.caveGardenStream;
}
export function updateCaveGardenStream(scene,initial=false){
 const state=scene.caveGardenStream,p=scene.motion?.position??scene.position;if(!state||!p)return;
 const d=q=>Math.hypot(q.x-p.x,q.y-p.y);
 for(const [id,entry] of state.active)if(d(entry.cell)>RETIRE||!annexVisible(scene.layout,entry.cell)){
  entry.view?.destroy();state.active.delete(id);state.retired++;
 }
 const work=[],cols=scene.layout.grid[0].length,rows=scene.layout.grid.length,cx=Math.floor(p.x/64),cy=Math.floor(p.y/64),r=Math.ceil(NEAR/64);
 for(let j=Math.max(0,cy-r);j<=Math.min(rows-1,cy+r);j++)for(let i=Math.max(0,cx-r);i<=Math.min(cols-1,cx+r);i++){const cell=state.byId.get(j*cols+i);if(cell&&!state.active.has(cell.id)){const distance=d(cell);if(distance<NEAR&&annexVisible(scene.layout,cell))work.push({cell,distance});}}
 work.sort((a,b)=>a.distance-b.distance||a.cell.id-b.cell.id);
 let n=0,views=[...state.active.values()].filter(v=>v.view).length;
 for(const {cell} of work){if(n++>=(initial?14:BUDGET)||state.active.size>=MAX_ATTEMPTS||views>=MAX)break;
  const view=caveGarden(scene,cell.x,cell.y,randomSource(cell.seed))??null;state.active.set(cell.id,{cell,view});state.attempted++;if(view){state.created++;views++;}
 }
 return state;
}
