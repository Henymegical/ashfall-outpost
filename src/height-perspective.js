import {surfaceBounds,terrainHeight,projectSurface,unprojectSurface} from '../shared/simulation/terrain.js';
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
export function makeHeightField(width=2240,height=1920,step=12,rotating=false){
  const b=surfaceBounds(width,height),pad=rotating?40:850,x=Math.floor((b.left-pad)/step)*step,y=Math.floor((b.top-pad)/step)*step;
  const diagonal=Math.hypot(width,height);
  const w=rotating?Math.ceil((diagonal+2*pad)/step)+2:Math.ceil((b.right+pad-x)/step)+1;
  const h=rotating?Math.ceil((diagonal*Math.SQRT1_2+192+2*pad)/step)+2:Math.ceil((b.bottom+pad-y)/step)+1;
  const data=new Uint8Array(w*h),minimum=-96,range=224;
  if(rotating){
    // Scan-convert the exact terrain faces into a fixed-size lens texture.
    data.fill(Math.round(-minimum*255/range));
    function triangle(a,b,c){
      const dx=b.x-a.x,dy=b.y-a.y,ex=c.x-a.x,ey=c.y-a.y,D=dx*ey-dy*ex;
      for(let j=Math.ceil(Math.min(a.y,b.y,c.y));j<=Math.max(a.y,b.y,c.y);j++)
        for(let i=Math.ceil(Math.min(a.x,b.x,c.x));i<=Math.max(a.x,b.x,c.x);i++){
          const u=((i-a.x)*ey-(j-a.y)*ex)/D,v=((j-a.y)*dx-(i-a.x)*dy)/D;
          if(u>=-1e-6&&v>=-1e-6&&u+v<=1.000001)data[j*w+i]=Math.round((a.z+u*(b.z-a.z)+v*(c.z-a.z)-minimum)*255/range);
        }
    }
    const grid=[];
    for(let j=0;j<=height;j+=32)for(let i=0;i<=width;i+=32){
      const p=projectSurface(i,j),n=grid.length,k=width/32+1;
      grid.push({x:(p.x-x)/step,y:(p.y-y)/step,z:terrainHeight(i,j)});
      if(i&&j){
        triangle(grid[n-k-1],grid[n-k],grid[n]);
        triangle(grid[n-k-1],grid[n],grid[n-1]);
      }
    }
  }else for(let j=0;j<h;j++)for(let i=0;i<w;i++){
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