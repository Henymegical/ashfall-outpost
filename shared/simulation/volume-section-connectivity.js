import {caveSectionRoof} from './volume-cave-walk-slice.js';
// A camera-only connected component of air in a local physical slab. It never
// enters collision, digging, navigation, world edits, or player authority.
// Occupancy is sampled lazily so distant enclosed chambers do not cost a
// full-volume scan. Six-neighbour adjacency avoids corner-only connections.
export function connectedSectionAir(side,layers,seed,sample){
 const count=side*side*layers,plane=side*side,marks=new Uint8Array(count),queue=new Int32Array(count);
 const id=(x,y,z)=>z*plane+y*side+x;
 function can(x,y,z){if(x<0||y<0||z<0||x>=side||y>=side||z>=layers)return false;const i=id(x,y,z);if(marks[i])return marks[i]===2;const solid=sample(x,y,z)>=0;marks[i]=solid?1:2;return !solid;}
 // The sample nearest the head ought to be air, but a quantized narrow
 // corridor can put it inside rock. Pick only a directly neighbouring seed.
 let initial=null;
 for(const [x,y,z] of [seed,[seed[0],seed[1],seed[2]+1],[seed[0],seed[1],seed[2]-1],[seed[0]+1,seed[1],seed[2]],[seed[0]-1,seed[1],seed[2]],[seed[0],seed[1]+1,seed[2]],[seed[0],seed[1]-1,seed[2]]]){if(can(x,y,z)){initial=[x,y,z];break;}}
 if(!initial)return null;
 const start=id(...initial),seen=new Uint8Array(count);seen[start]=1;queue[0]=start;let head=0,end=1;
 while(head<end){const i=queue[head++],z=Math.floor(i/plane),off=i%plane,y=Math.floor(off/side),x=off%side;
  for(const [nx,ny,nz] of [[x-1,y,z],[x+1,y,z],[x,y-1,z],[x,y+1,z],[x,y,z-1],[x,y,z+1]]){
   if(nx<0||ny<0||nz<0||nx>=side||ny>=side||nz>=layers)continue;const j=id(nx,ny,nz);if(seen[j]||!can(nx,ny,nz))continue;seen[j]=1;queue[end++]=j;
  }
 }
 return {seen,count:end,top:seen.subarray((layers-1)*plane)};
}

// Presentation-only occlusion test against the same physical cap as the
// rendered cutaway. Sample the *oblique camera ray*, not a flat radial point.
export function sectionApertureVisible(section,eye,point,requireOpening=false){
 if(!section?.mask)return true;
 const {base,center=[0,0,0],slope,rear=[0,0,0],side,step,n,radial,right,forward,mask}=section;
 const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],height=p=>section.roof?Math.hypot(...p)-caveSectionRoof(section,p):Math.hypot(...p)-dot(p,slope)+dot(center,slope)-base-Math.max(0,Math.min(100,dot(p,rear)-dot(center,rear)))*.26;
 if(height(eye)<=0)return true;
 const at=t=>eye.map((v,i)=>v+(point[i]-v)*t);let lo=0,hi=1;
 // An above-roof sprite can otherwise float over a dark sealed pocket.
 // For terrain-anchored decor test its screen ray through to the aperture.
 if(height(point)>=-.5){
  if(!requireOpening)return true;
  while(hi<2&&height(at(hi))>0)hi+=.125;
  if(height(at(hi))>0)return false;
 }
 // A point below the cap intersects the radial cut once from the near eye.
 for(let k=0;k<14;k++){const mid=(lo+hi)*.5;if(height(at(mid))>0)lo=mid;else hi=mid;}
 const p=at((lo+hi)*.5),d=dot(p,radial);if(d<=0)return false;
 const x=n+dot(p,right)/d*base/step,y=n+dot(p,forward)/d*base/step;
 if(x<0||y<0||x>=side-1||y>=side-1)return false;
 const ix=Math.floor(x),iy=Math.floor(y),u=x-ix,v=y-iy,i=iy*side+ix;
 const open=mask[i]*(1-u)*(1-v)+mask[i+1]*u*(1-v)+mask[i+side]*(1-u)*v+mask[i+side+1]*u*v;
 return open>=.46;
}
