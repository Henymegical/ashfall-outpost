import {caveCanStand} from './cave-creature-ai.js';
import {RADIUS} from './world.js';
export const NAV_STEP=32;
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const pointRect=(p,x,y,w,h)=>{
 const dx=Math.max(x-p.x,0,p.x-x-w),dy=Math.max(y-p.y,0,p.y-y-h);return dx*dx+dy*dy;
};
function segmentRect(a,b,x,y,w,h){
 const dx=b.x-a.x,dy=b.y-a.y,len=dx*dx+dy*dy;
 let lo=0,hi=1;
 for(const [p,d,min,max] of [[a.x,dx,x,x+w],[a.y,dy,y,y+h]]){
  if(Math.abs(d)<1e-10){if(p<min||p>max){lo=2;break;}continue;}
  const t=(min-p)/d,u=(max-p)/d;lo=Math.max(lo,Math.min(t,u));hi=Math.min(hi,Math.max(t,u));
 }
 if(lo<=hi)return 0;
 let best=Math.min(pointRect(a,x,y,w,h),pointRect(b,x,y,w,h));
 if(len)for(const [px,py] of [[x,y],[x+w,y],[x,y+h],[x+w,y+h]]){
  const t=Math.max(0,Math.min(1,((px-a.x)*dx+(py-a.y)*dy)/len)),ex=px-a.x-dx*t,ey=py-a.y-dy*t;best=Math.min(best,ex*ex+ey*ey);
 }
 return best;
}
// Exact swept circle versus each wall/vein rectangle. Sampling alone can
// miss the corner of a rock between two valid route nodes.
export function caveRouteClear(layout,veins,a,b,radius=RADIUS){
 const x0=Math.min(a.x,b.x)-radius,y0=Math.min(a.y,b.y)-radius,x1=Math.max(a.x,b.x)+radius,y1=Math.max(a.y,b.y)+radius;
 const cols=layout.grid[0].length,r2=radius*radius;
 for(let y=Math.floor(y0/64);y<=Math.floor(y1/64);y++)for(let x=Math.floor(x0/64);x<=Math.floor(x1/64);x++){
  const cell=layout.grid[y]?.[x];
  if(cell&&(!['#','d'].includes(cell)||layout.dug?.has(y*cols+x)))continue;
  if(segmentRect(a,b,x*64,y*64,64,64)<r2)return false;
 }
 for(const v of veins){if(v.excavation)continue;const p=v.center??v;
  if(p.x+16<x0||p.x-16>x1||p.y+16<y0||p.y-16>y1)continue;
  if(segmentRect(a,b,p.x-16,p.y-16,32,32)<r2)return false;
 }
 return true;
}
const grids=new WeakMap();
function navigationGrid(layout,veins,radius){
 const previous=grids.get(layout),revision=layout.dug?.size??0;
 // Veins are immutable-position finite blockers removed after mining. Include
 // their IDs to avoid stale connectivity if a test or replica replaces one.
 const signature=veins.filter(v=>!v.excavation).map(v=>v.id??v.x+':'+v.y).join(',');
 if(previous?.revision===revision&&previous.signature===signature&&previous.radius===radius)return previous;
 const cols=Math.floor(layout.relief.width/NAV_STEP),rows=Math.floor(layout.relief.heightUnits/NAV_STEP),size=cols*rows;
 const points=Array.from({length:size},(_,id)=>({x:(id%cols+.5)*NAV_STEP,y:(Math.floor(id/cols)+.5)*NAV_STEP,id}));
 const legal=new Uint8Array(size);
 for(const p of points)legal[p.id]=Number(caveCanStand(layout,veins,p.x,p.y,radius));
 const result={revision,signature,radius,cols,rows,points,legal,edges:new Map()};grids.set(layout,result);return result;
}
function nearPoints(grid,target,range){
 const {cols,rows,points,legal}=grid,result=[];
 for(let y=Math.max(0,Math.floor((target.y-range)/NAV_STEP));y<=Math.min(rows-1,Math.floor((target.y+range)/NAV_STEP));y++)
  for(let x=Math.max(0,Math.floor((target.x-range)/NAV_STEP));x<=Math.min(cols-1,Math.floor((target.x+range)/NAV_STEP));x++){
   const id=y*cols+x,p=points[id],d=distance(p,target);if(legal[id]&&d<=range)result.push({p,d});
  }
 return result.sort((a,b)=>a.d-b.d||a.p.id-b.p.id);
}
function simplify(layout,veins,points,radius){
 const result=[points[0]];let i=0;
 while(i<points.length-1){
  let j=i+1;
  for(let k=i+2;k<points.length&&distance(points[i],points[k])<=224;k++)if(caveRouteClear(layout,veins,points[i],points[k],radius))j=k;
  result.push(points[j]);i=j;
 }
 return result;
}
// Deterministic path over actual collision geometry. A blocked target (for
// example a buried shaft) receives a legal approach, not a path through rock.
// No state mutation, no player relocation and no client authority implied.
export function caveRoute(layout,veins,start,target,{radius=RADIUS,maxNodes=10000}={}){
 if(!layout?.relief||!start||!target||!Number.isFinite(target.x)||!Number.isFinite(target.y))return null;
 if(!caveCanStand(layout,veins,start.x,start.y,radius))return null;
 const blocked=!caveCanStand(layout,veins,target.x,target.y,radius);
 if(!blocked&&caveRouteClear(layout,veins,start,target,radius))return {points:[{x:start.x,y:start.y},{x:target.x,y:target.y}],length:distance(start,target),blocked:false,goal:{x:target.x,y:target.y}};
 const grid=navigationGrid(layout,veins,radius),{cols,rows,points,legal,edges}=grid;
 const starts=nearPoints(grid,start,62).filter(v=>caveRouteClear(layout,veins,start,v.p,radius));
 const allGoals=nearPoints(grid,target,blocked?104:62).filter(v=>blocked||caveRouteClear(layout,veins,v.p,target,radius));
 if(!starts.length||!allGoals.length)return null;
 // Several approach points can lie on different faces of a blocked tile.
 // Keep all within the target radius and choose by real route + residual.
 const goals=new Map(allGoals.map(v=>[v.p.id,v.d])),open=[],best=new Float64Array(points.length).fill(Infinity),prev=new Int32Array(points.length).fill(-2);
 const push=n=>{let i=open.length;open.push(n);while(i>0){const parent=(i-1)>>1;if(open[parent].f<=n.f)break;open[i]=open[parent];i=parent;}open[i]=n;};
 const pop=()=>{const first=open[0],last=open.pop();if(open.length){let i=0;while(i*2+1<open.length){let j=i*2+1;if(j+1<open.length&&open[j+1].f<open[j].f)j++;if(open[j].f>=last.f)break;open[i]=open[j];i=j;}open[i]=last;}return first;};
 for(const {p,d} of starts){best[p.id]=d;prev[p.id]=-1;push({id:p.id,g:d,f:d+distance(p,target)});}
 let chosen=null,score=Infinity,visited=0;
 while(open.length&&visited++<maxNodes){
  const n=pop(),p=points[n.id];if(n.g>best[n.id]+1e-6)continue;if(n.f>=score)break;
  if(goals.has(n.id)){
   const value=n.g+goals.get(n.id)*(blocked?2:1);if(value<score){score=value;chosen=n.id;}
  }
  const x=n.id%cols,y=Math.floor(n.id/cols);
  for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]]){
   const a=x+dx,b=y+dy,id=b*cols+a;if(a<0||b<0||a>=cols||b>=rows||!legal[id])continue;
   const q=points[id],cost=n.g+NAV_STEP*Math.hypot(dx,dy);if(cost>=best[id])continue;
   const edge=Math.min(n.id,id)*points.length+Math.max(n.id,id);let clear=edges.get(edge);
   if(clear===undefined){clear=caveRouteClear(layout,veins,p,q,radius);edges.set(edge,clear);}if(!clear)continue;
   best[id]=cost;prev[id]=n.id;push({id,g:cost,f:cost+distance(q,target)});
  }
 }
 if(chosen===null)return null;
 const route=[];for(let id=chosen;id>=0;id=prev[id])route.unshift(points[id]);route.unshift({x:start.x,y:start.y});
 if(!blocked)route.push({x:target.x,y:target.y});
 const simple=simplify(layout,veins,route,radius),length=simple.slice(1).reduce((sum,p,i)=>sum+distance(simple[i],p),0);
 return {points:simple.map(({x,y})=>({x,y})),length,blocked,goal:{x:simple.at(-1).x,y:simple.at(-1).y}};
}

// A narrow natural crystal deposit can close an otherwise connected corridor.
// Show the safe approach to the first actual blocking vein instead of drawing
// a route through it. The player still has to mine it and recalculate.
export function caveNavigationPlan(layout,veins,start,target,options={}){
 const result=caveRoute(layout,veins,start,target,options);if(result)return result;
 const terrain=caveRoute(layout,[],start,target,options);if(!terrain)return null;
 const radius=options.radius??RADIUS;let last={x:start.x,y:start.y};const prefix=[last];
 for(let i=1;i<terrain.points.length;i++){
  const a=terrain.points[i-1],b=terrain.points[i],count=Math.max(1,Math.ceil(distance(a,b)/4));
  for(let k=1;k<=count;k++){
   const p={x:a.x+(b.x-a.x)*k/count,y:a.y+(b.y-a.y)*k/count};
   if(!caveCanStand(layout,veins,p.x,p.y,radius)){
    const vein=veins.find(v=>!v.excavation&&Math.hypot(Math.max(0,Math.abs((v.center??v).x-p.x)-16),Math.max(0,Math.abs((v.center??v).y-p.y)-16))<radius);
    if(!vein)return null;
    const valid=prefix.concat(last);const length=valid.slice(1).reduce((sum,q,i)=>sum+distance(valid[i],q),0);
    const center=vein.center??vein;return {points:valid,length,goal:last,blocked:true,obstruction:{id:vein.id,x:center.x,y:center.y,kind:vein.sealed?'sealed':'crystal'}};
   }
   last=p;
  }
  prefix.push(last);
 }
 return null;
}
