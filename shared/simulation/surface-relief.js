import {mixSeed} from './geography.js';
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
const mix=(a,b,t)=>a+(b-a)*t;
const hash=(seed,x,y)=>mixSeed(seed^Math.imul(x,0x1f123bb5)^Math.imul(y,0x5f356495))/4294967296;
function noise(seed,x,y,scale){
 const u=x/scale,v=y/scale,i=Math.floor(u),j=Math.floor(v),a=smooth(u-i),b=smooth(v-j);
 return mix(mix(hash(seed,i,j),hash(seed,i+1,j),a),mix(hash(seed,i,j+1),hash(seed,i+1,j+1),a),b)*2-1;
}
const rectDistance=(x,y,r)=>Math.hypot(Math.max(0,r.left-x,x-r.right),Math.max(0,r.top-y,y-r.bottom));
const terrace=z=>{
 const step=12,level=Math.floor(z/step),fraction=z/step-level;
 return (level+smooth((fraction-.43)/.14))*step;
};
// Apply natural landforms across the old regional silhouettes, not only
// colour/height changes at biome boundaries. The seed fixes all relief.
export function surfaceContour(seed,x,y){
 const macro=noise(seed,x,y,620),meso=noise(seed^0x149a12,x,y,245);
 const warp=noise(seed^0x61523,x,y,310)*140;
 const ridge=(1-Math.abs(noise(seed^0x9a71,x+warp,y-warp*.4,215)))**3;
 const hollow=noise(seed^0xfad3,x+warp*.2,y,125);
 return macro*30+meso*19+(ridge-.30)*19+hollow*5;
}
// An L1 distance transform projects the heights to a bound of 13 world
// units/32 cell in both axes. Preserve protected seed-specific level pads
// exactly even where the surrounding new landscape is mountainous.
function lipschitzMin(values,cols,rows,limit){
 for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){
  const i=y*cols+x;let v=values[i];
  if(x)v=Math.min(v,values[i-1]+limit);if(y)v=Math.min(v,values[i-cols]+limit);values[i]=v;
 }
 for(let y=rows-1;y>=0;y--)for(let x=cols-1;x>=0;x--){
  const i=y*cols+x;let v=values[i];
  if(x<cols-1)v=Math.min(v,values[i+1]+limit);if(y<rows-1)v=Math.min(v,values[i+cols]+limit);values[i]=v;
 }
}
export function shapeSurfaceRelief(world,heights,{step=32,limit=13,min=-72,max=96}={}){
 const rows=heights.length,cols=heights[0].length,n=rows*cols;
 const desired=new Float64Array(n),fixedUpper=new Float64Array(n).fill(Infinity),fixedNegativeLower=new Float64Array(n).fill(Infinity);
 const pads=[{left:740,right:1540,top:650,bottom:1360},...world.deposits.map(d=>({left:d.x,right:d.x+d.w,top:d.y,bottom:d.y+d.h})),
 {left:world.entry.x-80,right:world.entry.x+80,top:world.entry.y-115,bottom:world.entry.y+65}];
 for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
  const x=i*step,y=j*step,k=j*cols+i,z=heights[j][i];
  const distance=Math.min(...pads.map(r=>rectDistance(x,y,r)));
  const weight=smooth(distance/205);
  const relief=surfaceContour(world.seed,x,y);
  desired[k]=clamp(mix(z,terrace(z+relief),weight),min,max);
  if(distance===0){fixedUpper[k]=z;fixedNegativeLower[k]=-z;desired[k]=z;}
 }
 lipschitzMin(fixedUpper,cols,rows,limit);lipschitzMin(fixedNegativeLower,cols,rows,limit);
 for(let k=0;k<n;k++)desired[k]=clamp(desired[k],-fixedNegativeLower[k],fixedUpper[k]);
 lipschitzMin(desired,cols,rows,limit);
 return Array.from({length:rows},(_,j)=>Array.from({length:cols},(_,i)=>Math.max(desired[j*cols+i],-fixedNegativeLower[j*cols+i])));
}
