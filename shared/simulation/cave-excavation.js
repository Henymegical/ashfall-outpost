import {gearOreBonus} from './expedition-gear.js';
import {geologicalExcavationReward,caveOreAt} from './ore-geology.js';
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
  if(sites.length>=7+Math.min(6,sector))break;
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
export const WALL_MINE_RANGE=42;
export function isExcavatable(layout,id){
 const cols=layout.grid[0].length,rows=layout.grid.length,x=id%cols,y=Math.floor(id/cols);
 // Only the outside boundary and the single return recess are protected.
 if(!Number.isInteger(id)||x<1||x>=cols-1||y<1||y>=rows-1||layout.dug.has(id))return false;
 if(!['#','d'].includes(layout.grid[y]?.[x]))return false;
 const ex=Math.floor(layout.exit.x/64),ey=Math.floor(layout.exit.y/64);
 return !(x===ex&&y===ey+1);
}
export function excavationOpen(layout,ids){
 if(!layout?.dug)return;
 layout.dug.clear();for(const id of ids)if(isExcavatable(layout,id))layout.dug.add(id);
}
export function wallMineCandidate(layout,position,id){
 if(!isExcavatable(layout,id)||!layout.open(position.x,position.y,3))return null;
 const cols=layout.grid[0].length,cx=id%cols,cy=Math.floor(id/cols),x=(cx+.5)*64,y=(cy+.5)*64;
 const clamp=(v,l,h)=>Math.max(l,Math.min(h,v)),faces=[];
 // Reach is measured to an actually exposed wall face, not the centre of
 // a big tile. A corner or oblique approach is just as valid as head-on.
 for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
  const nx=cx+dx,ny=cy+dy,cell=layout.grid[ny]?.[nx];
  if(!cell||(['#','d'].includes(cell)&&!layout.dug.has(ny*cols+nx)))continue;
  const fx=dx?x+dx*32:clamp(position.x,x-30,x+30),fy=dy?y+dy*32:clamp(position.y,y-30,y+30);
  const ax=fx+dx*2,ay=fy+dy*2,range=Math.hypot(ax-position.x,ay-position.y);
  if(range>WALL_MINE_RANGE)continue;
  let clear=true;const steps=Math.max(1,Math.ceil(range/3));
  for(let i=1;i<=steps;i++){const f=i/steps,px=position.x+(ax-position.x)*f,py=position.y+(ay-position.y)*f;if(!layout.open(px,py,.5)){clear=false;break;}}
  if(clear)faces.push({x:fx,y:fy,dx,dy,range});
 }
 faces.sort((a,b)=>a.range-b.range);if(!faces.length)return null;
 return {x,y,id,face:faces[0],faces,excavation:true,kind:'excavation',geology:caveOreAt(layout,id)};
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
 const walls=nearbyWallTargets(layout,position).sort((a,b)=>a.face.range-b.face.range);
 if(typeof requestedId==='string'){
  if(requestedId.startsWith('wall:'))return wallMineCandidate(layout,position,Number(requestedId.slice(5)));
  if(requestedId.startsWith('vein:'))return crystals.find(v=>v.id===Number(requestedId.slice(5)))??null;
  return null;
 }
 return crystals[0]??walls[0]??null;
}
function screenPolygonDistance(p,poly){
 let inside=false,best=Infinity;
 for(let i=0,j=poly.length-1;i<poly.length;j=i++){
  const a=poly[j],b=poly[i],dx=b.x-a.x,dy=b.y-a.y,len=dx*dx+dy*dy;
  if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)inside=!inside;
  const t=len?Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/len)):0;
  best=Math.min(best,Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy));
 }
 return inside?0:best;
}
export function caveMiningAim(layout,veins,position,screen){
 const crystals=veins.filter(v=>!v.excavation&&Math.hypot((v.center??v).x-position.x,(v.center??v).y-position.y)<56);
 const walls=nearbyWallTargets(layout,position),all=[];
 for(const t of crystals){const p=t.center??t,at=layout.relief.project(p.x,p.y,14);all.push({id:'vein:'+t.id,score:Math.max(0,Math.hypot(at.x-screen.x,at.y-screen.y)-9),depth:at.y+14});}
 for(const t of walls)for(const {dx,dy} of t.faces){
  const point=(u,z,inset=0)=>layout.relief.project(t.x+dx*(32-inset)-dy*u,t.y+dy*(32-inset)+dx*u,z);
  const a=point(-32,0),b=point(32,0),c=point(32,48,8),d=point(32,48,15),e=point(-32,48,15),f=point(-32,48,8);
  const score=screenPolygonDistance(screen,[a,b,c,d,e,f]);
  all.push({id:'wall:'+t.id,score,depth:Math.max(a.y,b.y)});
 }
 all.sort((a,b)=>a.score-b.score||b.depth-a.depth);
 return all[0]?.score<=44?all[0].id:null;
}
export function mineableTime(vein){return vein?.excavation?excavationDuration:vein?.sealed?1750:1100;}
export function rewardExcavation(bag,sector,id,layout,gear){
 const reward=layout?geologicalExcavationReward(layout,id):excavationReward(sector,id);
 const mineral=layout?caveOreAt(layout,id):null;
 if(mineral)reward[mineral.key]+=gearOreBonus(gear);
 for(const [k,n] of Object.entries(reward))bag[k]=(bag[k]??0)+n;return reward;
}
