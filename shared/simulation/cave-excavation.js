import {mixSeed,randomSource} from './geography.js';

// Limited, seeded deposits grow into otherwise solid rock. All original
// routes remain intact; a deposit is a sequence of actual blocked tiles,
// not a collectible drawn on open floor. A mined cell stays open.
export const excavationDuration=2600;
export const excavationReward=(sector,id)=>({stone:2+(id%3===0?1:0),...(id%4===0?{ore:1}:{}),...(sector>1&&id%5===0?{resonite:1}:{}),...(sector===1&&id%7===0?{crystal:1}:{})});
export function appendExcavation(grid,rooms,seed,sector){
 const rows=grid.length,cols=grid[0].length,rand=randomSource(mixSeed((seed??5409)^Math.imul(sector,0x39eac11)));
 const dirs=[[1,0],[-1,0],[0,1],[0,-1]],sites=[];
 const candidates=[];
 for(let y=2;y<rows-2;y++)for(let x=2;x<cols-2;x++){
  if(grid[y][x]!=='.')continue;
  for(const [dx,dy] of dirs){
   const at=n=>({x:x+n*dx,y:y+n*dy});
   const cells=[];
   for(let n=1;n<=4;n++){
    const p=at(n);
    if(p.x<2||p.x>=cols-2||p.y<2||p.y>=rows-2||grid[p.y][p.x]!=='#')break;
    // Keep a wall flank on both sides and solid rock beyond. This cannot
    // cut a shortcut into a room or interfere with a mandatory shaft.
    if(!dirs.every(([a,b])=>(n===1&&a===-dx&&b===-dy)||grid[p.y+b]?.[p.x+a]==='#'))break;
    cells.push(p);
   }
   if(cells.length<2)continue;
   const near=Math.hypot(x-rooms[0].x,y-rooms[0].y);
   candidates.push({x,y,cells,near,score:rand()+cells.length*.06});
  }
 }
 // Guarantee that an early deposit is visible in the first few rooms.
 const first=candidates.sort((a,b)=>a.near-b.near||b.score-a.score)[0];
 candidates.sort((a,b)=>b.score-a.score);if(first)candidates.unshift(first);
 for(const c of candidates){
  if(sites.length>=7+sector)break;
  if(sites.some(s=>Math.hypot(s.x-c.x,s.y-c.y)<5))continue;
  if(!c.cells.every(p=>grid[p.y][p.x]==='#'&&dirs.every(([a,b])=>grid[p.y+b]?.[p.x+a]!=='d')))continue;
  // Some deposits fan out at the back into a small work chamber.
  // Reserve the side cells only when still enclosed by solid rock.
  const path=c.cells.slice(),end=path.at(-1),first=path[0],dx=first.x-c.x,dy=first.y-c.y;
  if(path.length>=3){
   for(const sign of [1,-1]){
    const side=[end,path.at(-2)].map(p=>({x:p.x-dy*sign,y:p.y+dx*sign}));
    if(side.every(p=>p.x>1&&p.x<cols-2&&p.y>1&&p.y<rows-2&&grid[p.y][p.x]==='#'&&dirs.every(([a,b])=>grid[p.y+b]?.[p.x+a]==='#'))){
      path.push(...side.reverse());break;
    }
   }
  }
  const ids=path.map(p=>{grid[p.y][p.x]='d';return p.y*cols+p.x;});
  sites.push({x:c.x,y:c.y,ids});
 }
 return sites;
}
export const WALL_MINE_RANGE=72;
export function isExcavatable(layout,id){
 const cols=layout.grid[0].length,rows=layout.grid.length,x=id%cols,y=Math.floor(id/cols);
 // Leave a two-cell world rim and the natural exit recess intact.
 if(!Number.isInteger(id)||x<2||x>=cols-2||y<2||y>=rows-2||layout.dug.has(id))return false;
 if(!['#','d'].includes(layout.grid[y]?.[x]))return false;
 const ex=Math.floor(layout.exit.x/64),ey=Math.floor(layout.exit.y/64);
 return !(Math.abs(x-ex)<=1&&y>=ey&&y<=ey+2);
}
export function excavationOpen(layout,ids){
 if(!layout?.dug)return;
 layout.dug.clear();for(const id of ids)if(isExcavatable(layout,id))layout.dug.add(id);
}
export function wallMineCandidate(layout,position,id){
 if(!isExcavatable(layout,id)||!layout.open(position.x,position.y,3))return null;
 const cols=layout.grid[0].length,cx=id%cols,cy=Math.floor(id/cols),x=(cx+.5)*64,y=(cy+.5)*64;
 const dx=x-position.x,dy=y-position.y,d=Math.hypot(dx,dy);
 if(d>WALL_MINE_RANGE||d<1)return null;
 // Only expose the first rock intersected by the ray: no mining through
 // another wall or remote hit even when a client supplies a target ID.
 for(let n=4;n<=d;n+=4){
  const px=position.x+dx*n/d,py=position.y+dy*n/d;
  if(Math.floor(px/64)===cx&&Math.floor(py/64)===cy)return {x,y,id,excavation:true,kind:'excavation'};
  const col=Math.floor(px/64),row=Math.floor(py/64),cell=layout.grid[row]?.[col];
  if(!cell||(['#','d'].includes(cell)&&!layout.dug.has(row*cols+col)))return null;
 }
 return null;
}
export function nearbyWallTargets(layout,position){
 const cols=layout.grid[0].length,x=Math.floor(position.x/64),y=Math.floor(position.y/64),targets=[];
 for(let j=y-1;j<=y+1;j++)for(let i=x-1;i<=x+1;i++){
  const t=wallMineCandidate(layout,position,j*cols+i);if(t)targets.push(t);
 }
 return targets;
}
export function caveMineTarget(layout,veins,position,requestedId=null){
 const crystals=veins.filter(v=>!v.excavation&&Math.hypot((v.center??v).x-position.x,(v.center??v).y-position.y)<56)
  .sort((a,b)=>Math.hypot((a.center??a).x-position.x,(a.center??a).y-position.y)-Math.hypot((b.center??b).x-position.x,(b.center??b).y-position.y));
 const walls=nearbyWallTargets(layout,position).sort((a,b)=>Math.hypot(a.x-position.x,a.y-position.y)-Math.hypot(b.x-position.x,b.y-position.y));
 if(typeof requestedId==='string'){
  if(requestedId.startsWith('wall:'))return wallMineCandidate(layout,position,Number(requestedId.slice(5)));
  if(requestedId.startsWith('vein:'))return crystals.find(v=>v.id===Number(requestedId.slice(5)))??null;
  return null;
 }
 return crystals[0]??walls[0]??null;
}
export function caveMiningAim(layout,veins,position,screen){
 const crystals=veins.filter(v=>!v.excavation&&Math.hypot((v.center??v).x-position.x,(v.center??v).y-position.y)<56);
 const walls=nearbyWallTargets(layout,position);
 const all=[...crystals,...walls].map(t=>{
  const p=t.center??t,at=layout.relief.project(p.x,p.y,t.excavation?22:14);
  return {id:(t.excavation?'wall:':'vein:')+t.id,score:Math.hypot(at.x-screen.x,at.y-screen.y)};
 }).sort((a,b)=>a.score-b.score);
 return all[0]?.score<=52?all[0].id:null;
}
export function mineableTime(vein){return vein?.excavation?excavationDuration:vein?.sealed?1750:1100;}
export function rewardExcavation(bag,sector,id){
 const reward=excavationReward(sector,id);
 for(const [k,n] of Object.entries(reward))bag[k]=(bag[k]??0)+n;return reward;
}
