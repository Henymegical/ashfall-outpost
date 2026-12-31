import {sampleVolumeDensity,vnorm,vscale,vadd,vsub,vdot,vlength,volumeDepth} from './planet-volume.js';
import {volumeCanOccupy} from './planet-volume-player.js';

// Visual flood on actual walkable surfaces, not on one horizontal plane.
// Each chart cell selects the floor reachable from its parent. A vertical
// solid-to-air crossing, body clearance and the connecting step are all
// required. Stacked floors do not merge. No mutation of world or geometry.
export function caveWalkSlice(world,center,{base,side,n,step,radial,right,forward}){
 const count=side*side,mask=new Uint8Array(count),floor=new Float32Array(count),queue=new Int32Array(count),seen=new Uint8Array(count),roof=new Uint8Array(count),start=vlength(center);
 const dirs=Array.from({length:count},(_,i)=>vnorm(vadd(vscale(radial,base),vadd(vscale(right,(i%side-n)*step),vscale(forward,(Math.floor(i/side)-n)*step)))));
 floor.fill(NaN);roof.fill(127);
 const p=(i,r)=>vscale(dirs[i],r);
 const density=(i,r)=>sampleVolumeDensity(world,p(i,r));
 const nearFloor=(i,reference)=>{
  let best=null,dist=Infinity;
  // Search a bounded vertical neighbourhood only; additional climbs and
  // descents become visible by traversing connected neighbours.
  let lo=reference-28,prev=density(i,lo);
  for(let hi=lo+4;hi<=reference+20;hi+=4){
   const value=density(i,hi);
   if(prev>=0&&value<0){
    let a=hi-4,b=hi;for(let j=0;j<6;j++){const mid=(a+b)*.5;if(density(i,mid)>=0)a=mid;else b=mid;}
    const r=(a+b)*.5,d=Math.abs(r-reference);
    if(d<dist&&r-start>-200&&r-start<200&&volumeDepth(world,p(i,r))>10&&density(i,r+12)<0&&density(i,r+25)<0&&volumeCanOccupy(world,p(i,r+1.5))){best=r;dist=d;}
   }prev=value;
  }
  return best;
 };
 const idx=n*side+n,initial=nearFloor(idx,start);
 if(initial===null)return null;
 let head=0,end=1;queue[0]=idx;mask[idx]=1;floor[idx]=initial;
 const neighbours=i=>[i%side?i-1:-1,i%side<side-1?i+1:-1,i>=side?i-side:-1,i<count-side?i+side:-1];
 while(head<end){
  const i=queue[head++],r=floor[i];
  for(const j of neighbours(i)){
   if(j<0||mask[j]||seen[j]>=3)continue;
   seen[j]++;const f=nearFloor(j,r);if(f===null||f-r>18||r-f>25)continue;
   // At the midpoint allow a raised capsule for the real <=12 step.
   const mid=vscale(vnorm(vadd(dirs[i],dirs[j])),(r+f)*.5+2);
   if(!volumeCanOccupy(world,mid)&&!volumeCanOccupy(world,vscale(vnorm(mid),Math.max(r,f)+5)))continue;
   mask[j]=1;floor[j]=f;queue[end++]=j;
  }
 }
 if(end<3)return null;
 // Dilation puts adjoining cap walls at compatible elevation. Unrelated
 // distant rock keeps its ordinary cap radius, hidden behind the section.
 // The cut follows natural clearance instead of shaving every passage at
 // one fixed head-height. Keep the near player's working area open, retain
 // taller textured walls farther away, but cut below real low ceilings.
 // The result depends on physical distance, not camera yaw, so an orbit does
 // not repeatedly rebuild a different cave or rotate its terrain.
 const cutHeights=new Float32Array(count);cutHeights.fill(NaN);
 const smooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
 for(let k=0;k<end;k++){
  const i=queue[k],r=floor[i],ground=p(i,r),d=vlength(vsub(ground,center)),desired=26+26*smooth((d-38)/150);
  let h=desired;
  for(let above=28;above<=desired+8;above+=4)if(density(i,r+above)>=0){h=Math.min(h,above-5);break;}
  cutHeights[i]=Math.max(r+20,r+h);
 }
 const ext=new Float32Array(cutHeights),next=new Float32Array(count); next.fill(NaN);
 for(let round=0;round<3;round++){
  for(let i=0;i<count;i++){
   if(Number.isFinite(ext[i])){next[i]=ext[i];continue;}
   const adj=neighbours(i).filter(j=>j>=0&&Number.isFinite(ext[j]));
   if(adj.length)next[i]=adj.reduce((sum,j)=>sum+ext[j],0)/adj.length;
  }
  ext.set(next);
 }
 // 2-unit quantisation is identical in CPU and GPU interpolation.
 for(let i=0;i<count;i++)if(Number.isFinite(ext[i]))roof[i]=Math.max(0,Math.min(255,Math.round((ext[i]-base)/2+127)));
 return {mask,floor,roof,count:end,min:Math.min(...queue.subarray(0,end).map(i=>Math.round(floor[i]))),max:Math.max(...queue.subarray(0,end).map(i=>Math.round(floor[i])))};
}
export function caveSectionCoordinates(section,p){
 const {radial,right,forward,base,n,step}=section,d=vdot(p,radial);
 return d<=0?null:[n+vdot(p,right)/d*base/step,n+vdot(p,forward)/d*base/step];
}
export function caveSectionRoof(section,p){
 if(!section?.roof)return null;const xy=caveSectionCoordinates(section,p);if(!xy)return section.base;
 const {side,roof,base}=section,x=Math.max(0,Math.min(side-1.00001,xy[0])),y=Math.max(0,Math.min(side-1.00001,xy[1])),ix=Math.floor(x),iy=Math.floor(y),u=x-ix,v=y-iy,i=iy*side+ix;
 return base+2*(roof[i]*(1-u)*(1-v)+roof[i+1]*u*(1-v)+roof[i+side]*(1-u)*v+roof[i+side+1]*u*v-127);
}
