import {surfaceBounds,terrainHeight,unprojectSurface} from '../shared/simulation/terrain.js';
export const HEIGHT_LENS_OVERSCAN=.87;
export const HEIGHT_LENS_MIN=.88,HEIGHT_LENS_MAX=1.12;
export const HEIGHT_LENS_STRENGTH=.00080,RADIAL_SMOOTH_RADIUS=530;
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
export function relativeHeightScale(z,reference,radius=0){
  return clamp(1+(z-reference)*HEIGHT_LENS_STRENGTH/Math.sqrt(1+(radius/RADIAL_SMOOTH_RADIUS)**2),HEIGHT_LENS_MIN,HEIGHT_LENS_MAX);
}
export function projectHeightLens(point,focus,reference,heightAt){
  const dx=point.x-focus.x,dy=point.y-focus.y,r=Math.hypot(dx,dy);
  const s=relativeHeightScale(heightAt(point.x,point.y),reference,r);
  return {x:focus.x+dx*s,y:focus.y+dy*s};
}
export function unprojectHeightLens(point,focus,reference,heightAt){
  const dx=point.x-focus.x,dy=point.y-focus.y,r=Math.hypot(dx,dy);
  if(r<.00001)return {x:focus.x,y:focus.y};
  let lo=r/HEIGHT_LENS_MAX,hi=r/HEIGHT_LENS_MIN;
  for(let i=0;i<8;i++){
    const m=(lo+hi)/2,x=focus.x+dx*m/r,y=focus.y+dy*m/r;
    if(m*relativeHeightScale(heightAt(x,y),reference,m)>r)hi=m;else lo=m;
  }
  const f=t=>t*relativeHeightScale(heightAt(focus.x+dx*t/r,focus.y+dy*t/r),reference,t);
  const a=f(lo),b=f(hi),m=lo+(hi-lo)*clamp((r-a)/Math.max(.00001,b-a),0,1);
  return {x:focus.x+dx*m/r,y:focus.y+dy*m/r};
}
// A continuous encoded height raster in the original projected plane. The CPU
// picker and the GPU lens use the identical bilinear height samples.
export function makeHeightField(width=2240,height=1920,step=12){
  const b=surfaceBounds(width,height),pad=850,x=Math.floor((b.left-pad)/step)*step,y=Math.floor((b.top-pad)/step)*step;
  const w=Math.ceil((b.right+pad-x)/step)+1,h=Math.ceil((b.bottom+pad-y)/step)+1;
  const data=new Uint8Array(w*h),minimum=-96,range=224;
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const p=unprojectSurface(x+i*step,y+j*step),z=terrainHeight(p.x,p.y);
    data[j*w+i]=Math.round(clamp((z-minimum)/range,0,1)*255);
  }
  // Suppress tiny projected triangle edges and isolated one-pixel elevation
  // fluctuations. This removes spatial and temporal jitter from the lens.
  const blur=new Float32Array(w*h),kernel=[1,4,6,4,1];
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    let sum=0;for(let k=-2;k<=2;k++)sum+=data[j*w+clamp(i+k,0,w-1)]*kernel[k+2];
    blur[j*w+i]=sum/16;
  }
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    let sum=0;for(let k=-2;k<=2;k++)sum+=blur[clamp(j+k,0,h-1)*w+i]*kernel[k+2];
    data[j*w+i]=Math.round(sum/16);
  }
  const heightAt=(px,py)=>{
    const u=clamp((px-x)/step,0,w-1),v=clamp((py-y)/step,0,h-1);
    const i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j;
    const at=(xx,yy)=>data[clamp(yy,0,h-1)*w+clamp(xx,0,w-1)];
    return minimum+(at(i,j)*(1-a)*(1-b)+at(i+1,j)*a*(1-b)+at(i,j+1)*(1-a)*b+at(i+1,j+1)*a*b)*range/255;
  };
  return {x,y,w,h,step,minimum,range,data,heightAt};
}