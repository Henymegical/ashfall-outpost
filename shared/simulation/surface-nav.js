import {filterPropsNear} from './prop-index.js';
import {canStand,distanceToProp} from './world.js';
const STEP=24;
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
function segmentClear(a,b,props,radius){
 const n=Math.max(1,Math.ceil(distance(a,b)/6));
 for(let i=1;i<=n;i++)if(!canStand(a.x+(b.x-a.x)*i/n,a.y+(b.y-a.y)*i/n,props,radius))return false;
 return true;
}
// A small, bounded obstacle route only for a raider whose normal steering no
// longer makes progress. Nodes start at the actual location, so no snapping or
// teleporting through collision. Keep the final approach to the target physical.
export function surfaceDetour(origin,target,props,radius=8,reach=25,maxNodes=1800){
 const goal=target.prop?point=>distanceToProp(point,target.prop):point=>distance(point,target);
 const pad=168,minX=Math.min(origin.x,target.x)-pad,maxX=Math.max(origin.x,target.x)+pad,minY=Math.min(origin.y,target.y)-pad,maxY=Math.max(origin.y,target.y)+pad;
 const relevant=filterPropsNear(props,minX,minY,maxX,maxY,p=>p.x+p.w>=minX&&p.x<=maxX&&p.y+p.h>=minY&&p.y<=maxY);
 const root={x:origin.x,y:origin.y,i:0,j:0,g:0,f:goal(origin),prev:null};
 const open=[root],cost=new Map([['0,0',0]]);let visited=0;
 function push(node){let i=open.length;open.push(node);while(i>0){const parent=(i-1)>>1;if(open[parent].f<=node.f)break;open[i]=open[parent];i=parent;}open[i]=node;}
 function pop(){const a=open[0],last=open.pop();if(open.length){let i=0;while(i*2+1<open.length){let c=i*2+1;if(c+1<open.length&&open[c+1].f<open[c].f)c++;if(open[c].f>=last.f)break;open[i]=open[c];i=c;}open[i]=last;}return a;}
 while(open.length&&visited++<maxNodes){
  const p=pop(),k=p.i+','+p.j;if(p.g>cost.get(k)+.001)continue;
  if(p.prev&&goal(p)<=reach+STEP*.52){const route=[];for(let n=p;n?.prev;n=n.prev)route.unshift({x:n.x,y:n.y});return route;}
  for(const [di,dj] of [[1,0],[0,1],[-1,0],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]]){
   const i=p.i+di,j=p.j+dj,x=origin.x+i*STEP,y=origin.y+j*STEP,k=i+','+j,g=p.g+STEP*Math.hypot(di,dj);
   if(x<minX||x>maxX||y<minY||y>maxY||g>=(cost.get(k)??Infinity)||!canStand(x,y,relevant,radius))continue;
   const q={x,y,i,j,g,prev:p};if(!segmentClear(p,q,relevant,radius))continue;
   cost.set(k,g);q.f=g+goal(q)*1.08;push(q);
  }
 }
 return null;
}
