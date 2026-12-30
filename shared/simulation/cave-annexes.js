import {mixSeed,randomSource} from './geography.js';

const TILE=64;
const profiles=Object.freeze({
 iron:{name:'Железистая полость',family:'hematite',tint:[17,3,-8],span:3,vent:0,crystal:1,creature:'runner'},
 tin:{name:'Кварцевая галерея',family:'cassiterite',tint:[-7,12,16],span:4,vent:0,crystal:2,creature:'spindle'},
 sulfur:{name:'Фумарольный карман',family:'sulfur',tint:[15,13,-8],span:3,vent:2,crystal:0,creature:'bell'},
 graphite:{name:'Графитовый шов',family:'resonite',tint:[-13,-8,8],span:4,vent:0,crystal:1,creature:'burrower'},
 metamorphic:{name:'Метаморфическая каверна',family:'cuprite',tint:[8,-7,14],span:4,vent:1,crystal:2,creature:'skitter'},
});
export const annexProfile=kind=>profiles[kind]??profiles.iron;
const defaultKind=n=>n<=6?'iron':n<=10?'tin':n<=15?'sulfur':n<=20?'graphite':'metamorphic';
const point=(x,y)=>({x:(x+.5)*TILE,y:(y+.5)*TILE});
// Expand into the previously solid envelope, never overwriting the native
// room graph or old vein/shaft IDs. Every annex has a real rock gate and a
// previously blocked connecting face; no opening is granted by a quest.
export function appendCaveAnnexes(grid,padding,seed,sector,exit){
 if(seed===null||sector<4||!padding)return [];
 const cols=grid[0].length,rows=grid.length,random=randomSource(mixSeed(seed^Math.imul(sector,0x6a09e667))),kind=defaultKind(sector),profile=annexProfile(kind);
 const dirs=[[1,0],[-1,0],[0,1],[0,-1]],id=(x,y)=>y*cols+x,inside=(x,y)=>x>=1&&y>=1&&x<cols-1&&y<rows-1;
 const solid=(x,y)=>inside(x,y)&&grid[y][x]==='#';
 const oldOpen=(x,y)=>grid[y]?.[x]!==undefined&&!['#','d'].includes(grid[y][x]);
 // The gate must be reachable from the original entrance without first
 // cutting an unrelated crystal. Use the same half-tile swept samples as
 // the world audit; no candidate is selected on the inaccessible side of
 // a narrow native vein. Existing geometry is never opened by generation.
 const stand=(x,y)=>{
  for(let j=Math.floor((y-10)/64);j<=Math.floor((y+10)/64);j++)for(let i=Math.floor((x-10)/64);i<=Math.floor((x+10)/64);i++){
   const ch=grid[j]?.[i];if(ch&&ch!=='#'&&ch!=='d')continue;
   const dx=x-Math.max(i*64,Math.min(x,(i+1)*64)),dy=y-Math.max(j*64,Math.min(y,(j+1)*64));if(dx*dx+dy*dy<100)return false;
  }
  for(let j=Math.floor((y-26)/64);j<=Math.floor((y+26)/64);j++)for(let i=Math.floor((x-26)/64);i<=Math.floor((x+26)/64);i++){
   if(grid[j]?.[i]!=='c')continue;const dx=Math.max(0,Math.abs((i+.5)*64-x)-16),dy=Math.max(0,Math.abs((j+.5)*64-y)-16);if(dx*dx+dy*dy<100)return false;
  }
  return true;
 };
 const loc=(x,y)=>x+y*4096,queue=[exit],reachable=new Set([loc(exit.x,exit.y)]);
 for(let k=0;k<queue.length;k++){const p=queue[k];for(const [dx,dy] of dirs){const x=p.x+dx*32,y=p.y+dy*32,key=loc(x,y);
  if(reachable.has(key)||!stand(x,y)||!stand((p.x+x)/2,(p.y+y)/2))continue;reachable.add(key);queue.push({x,y});}}
 const candidates=[];
 for(let y=padding;y<rows-padding;y++)for(let x=padding;x<cols-padding;x++){
  if(grid[y][x]!=='.'||!reachable.has(loc((x+.5)*64,(y+.5)*64))||Math.hypot((x+.5)*64-exit.x,(y+.5)*64-exit.y)<128)continue;
  for(const [dx,dy] of dirs){
   const border=dx===1?cols-3:dx===-1?2:dy===1?rows-3:2,depth=dx?Math.abs(border-x):Math.abs(border-y);
   if(depth<3||depth>13||!solid(x+dx,y+dy))continue;
   const cx=x+dx*depth,cy=y+dy*depth,tx=-dy,ty=dx;
   if(cx<padding&&dx!==-1||cx>=cols-padding&&dx!==1||cy<padding&&dy!==-1||cy>=rows-padding&&dy!==1)continue;
   // Long gallery parallel to the exterior. The terminal chamber's shape
   // uses actual tiles, with bevelled ends and a narrow three-tile depth.
   const cells=new Set(),corridor=new Set(),chamber=new Set(),gate=id(x+dx,y+dy);
   for(let n=1;n<depth;n++)corridor.add(id(x+dx*n,y+dy*n));
   for(let side=-profile.span;side<=profile.span;side++)for(let along=-1;along<=1;along++){
    if(Math.abs(side)===profile.span&&Math.abs(along)===1)continue;
    const px=cx+tx*side+dx*along,py=cy+ty*side+dy*along;if(!inside(px,py))continue;chamber.add(id(px,py));
   }
   for(const p of corridor)cells.add(p);for(const p of chamber)cells.add(p);
   if(chamber.size<13||!cells.has(gate))continue;
   // The only legal connection with the established cave is the gate.
   let valid=true;for(const p of cells){const a=p%cols,b=Math.floor(p/cols);if(!solid(a,b)){valid=false;break;}
    if(p!==gate&&dirs.some(([u,v])=>oldOpen(a+u,b+v))){valid=false;break;}}
   if(!valid)continue;
   const score=depth*.095+random()*1.8-Math.hypot((x+.5)*64-exit.x,(y+.5)*64-exit.y)/1800;
   candidates.push({x,y,dx,dy,tx,ty,cx,cy,gate,cells,corridor,chamber,score});
  }
 }
 candidates.sort((a,b)=>a.score-b.score||a.gate-b.gate);
 const annexes=[];
 for(const a of candidates){
  if(annexes.length>=(sector>=10?2:1))break;
  // Recheck because another annex may have changed the same envelope.
  if([...a.cells].some(p=>!solid(p%cols,Math.floor(p/cols))||p!==a.gate&&dirs.some(([u,v])=>oldOpen(p%cols+u,Math.floor(p/cols)+v))))continue;
  const index=annexes.length,center=point(a.cx,a.cy),maxSide=profile.span-1,obstacles=[];
  for(const p of a.cells){const x=p%cols,y=Math.floor(p/cols);grid[y][x]=p===a.gate?'d':'.';}
  // Keep the central path open; native crystals and hot vents are real
  // obstacles/hazards in the far lateral lobes, not random objects on the lane.
  for(let n=0;n<profile.crystal+profile.vent;n++){
   const sign=n%2===0?-1:1,side=sign*Math.max(2,maxSide-Math.floor(n/2));
   const along=n>=2?-1:0,x=a.cx+a.tx*side+a.dx*along,y=a.cy+a.ty*side+a.dy*along,p=id(x,y);
   if(!a.chamber.has(p)||grid[y][x]!=='.')continue;
   const ch=n<profile.crystal?'c':'h';grid[y][x]=ch;obstacles.push(p);
  }
  // Resource seam remains solid and must be mined. Choose cells on the
  // original envelope-facing end and around the far lobe, never outer rim.
  const mineralIds=[];
  for(const p of a.chamber){const x=p%cols,y=Math.floor(p/cols);
   for(const [dx,dy] of dirs){const px=x+dx,py=y+dy,k=id(px,py);
    if(!solid(px,py)||mineralIds.includes(k)||a.cells.has(k))continue;
    // Keep resources behind actual walls instead of pre-opening free loot.
    if((px*a.dx+py*a.dy)<(a.cx*a.dx+a.cy*a.dy)-1)continue;
    if(mineralIds.length<7+Math.min(3,Math.floor(sector/6)))mineralIds.push(k);
   }
  }
  // Mark the vein-bearing cells only as mineable material; collision remains
  // solid before extraction and the original outer protective rim is intact.
  for(const p of mineralIds)grid[Math.floor(p/cols)][p%cols]='d';
  annexes.push({id:'annex:'+sector+':'+index,kind,gateId:a.gate,gate:point(a.gate%cols,Math.floor(a.gate/cols)),anchor:point(a.x,a.y),center,room:{x:a.cx,y:a.cy,rx:a.tx?profile.span:1.6,ry:a.ty?profile.span:1.6},cells:[...a.cells],chamber:[...a.chamber],mineralIds,obstacles});
 }
 return annexes;
}

// A player may cut their own route rather than the authored fracture. Any
// actually excavated boundary cell adjoining the chamber reveals it, so the
// renderer never hides accessible floor merely because the labelled gate is
// still intact.
export function annexDiscovered(layout,annex){
 if(!annex)return true;if(layout.dug?.has(annex.gateId))return true;
 const cols=layout.grid[0].length,own=new Set(annex.cells);
 for(const id of annex.cells){if(id===annex.gateId)continue;const x=id%cols,y=Math.floor(id/cols);
  for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){const next=(y+dy)*cols+x+dx;if(dx+x<0||dx+x>=cols||own.has(next))continue;if(layout.dug?.has(next))return true;}
 }
 return false;
}
export function annexAt(layout,point){
 if(!layout.annexes?.length||!point)return null;const p=point.center??point,id=Math.floor(p.y/64)*layout.grid[0].length+Math.floor(p.x/64);
 return layout.annexes.find(a=>a.cells.includes(id))??null;
}
export const annexVisible=(layout,point)=>annexDiscovered(layout,annexAt(layout,point));
