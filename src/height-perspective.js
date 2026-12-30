import {activeTerrain,surfaceBounds,terrainHeight,projectSurface,unprojectSurface} from '../shared/simulation/terrain.js';
import {basis} from './projection.js';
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
// Exactly the previous 5-tap separable kernel. Horizontal sums fit in
// 12 bits; keep them integral and unroll the interior, avoiding clamps
// and floating-point normalization for every single projected texel.
export function blurHeightSamples(data,w,h,workspace={}){
  const size=w*h,tmp=workspace.blur instanceof Uint16Array&&workspace.blur.length===size?workspace.blur:(workspace.blur=new Uint16Array(size));
  for(let j=0;j<h;j++){
    const row=j*w;
    if(w<5){for(let i=0;i<w;i++)tmp[row+i]=data[row+Math.max(0,i-2)]+4*data[row+Math.max(0,i-1)]+6*data[row+i]+4*data[row+Math.min(w-1,i+1)]+data[row+Math.min(w-1,i+2)];continue;}
    tmp[row]=11*data[row]+4*data[row+1]+data[row+2];
    tmp[row+1]=5*data[row]+6*data[row+1]+4*data[row+2]+data[row+3];
    for(let i=2,n=row+2;i<w-2;i++,n++)tmp[n]=data[n-2]+4*data[n-1]+6*data[n]+4*data[n+1]+data[n+2];
    const n=row+w-2,tail=n+1;
    tmp[n]=data[n-2]+4*data[n-1]+6*data[n]+5*data[tail];
    tmp[tail]=data[tail-2]+4*data[tail-1]+11*data[tail];
  }
  for(let j=0;j<h;j++){
    const a=Math.max(0,j-2)*w,b=Math.max(0,j-1)*w,c=j*w,d=Math.min(h-1,j+1)*w,e=Math.min(h-1,j+2)*w;
    for(let i=0;i<w;i++)data[c+i]=(tmp[a+i]+4*tmp[b+i]+6*tmp[c+i]+4*tmp[d+i]+tmp[e+i]+128)>>8;
  }
  return data;
}
// A continuous encoded height raster in the original projected plane. The CPU
// picker and the GPU lens use the identical bilinear height samples.
export function makeHeightField(width=2240,height=1920,step=12,rotating=false,workspace={},relief=null,origin={x:0,y:0}){
  const terrain=relief??activeTerrain;
  const pad=rotating?40:850,diagonal=Math.hypot(width,height);
  let b,projected;
  if(rotating){
    const cols=width/32+1,rows=height/32+1,count=cols*rows;
    if(workspace.terrain!==terrain||workspace.width!==width||workspace.height!==height||workspace.originX!==origin.x||workspace.originY!==origin.y){
      const base=new Float64Array(count*3);
      for(let j=0,k=0;j<rows;j++)for(let i=0;i<cols;i++,k++){
        const x=origin.x+i*32,y=origin.y+j*32;base[k*3]=x;base[k*3+1]=y;base[k*3+2]=(relief?.height??terrainHeight)(x,y);
      }
      Object.assign(workspace,{terrain,width,height,base,originX:origin.x,originY:origin.y});
    }
    projected=workspace.projected??=new Float64Array(count*2);
    if(projected.length!==count*2)projected=workspace.projected=new Float64Array(count*2);
    const {c,s,tilt}=basis(),base=workspace.base;
    let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
    for(let i=0,k=0;i<count;i++,k+=3){
      const px=base[k]*c-base[k+1]*s,py=(base[k]*s+base[k+1]*c)*tilt-base[k+2];
      projected[i*2]=px;projected[i*2+1]=py;
      left=Math.min(left,px);right=Math.max(right,px);top=Math.min(top,py);bottom=Math.max(bottom,py);
    }
    b={left,top,right,bottom};
  }else b=surfaceBounds(width,height);
  const x=Math.floor((b.left-pad)/step)*step,y=Math.floor((b.top-pad)/step)*step;
  const w=rotating?Math.ceil((diagonal+2*pad)/step)+2:Math.ceil((b.right+pad-x)/step)+1;
  const remote=!relief&&(origin.x+width>16384||origin.y+height>16384),heightSpan=remote?288:192;
  const h=rotating?Math.ceil((diagonal*Math.SQRT1_2+heightSpan+2*pad)/step)+2:Math.ceil((b.bottom+pad-y)/step)+1;
  const size=w*h,minimum=remote?-128:-96,range=remote?288:224;
  const data=workspace.data?.length===size?workspace.data:(workspace.data=new Uint8Array(size));
  if(rotating){
    data.fill(Math.round(-minimum*255/range));
    const cols=width/32+1,rows=height/32+1,base=workspace.base;
    for(let i=0;i<projected.length;i+=2){
      projected[i]=(projected[i]-x)/step;projected[i+1]=(projected[i+1]-y)/step;
    }
    function triangle(a,b,c){
      const ax=projected[a*2],ay=projected[a*2+1],bx=projected[b*2],by=projected[b*2+1],cx=projected[c*2],cy=projected[c*2+1];
      const dx=bx-ax,dy=by-ay,ex=cx-ax,ey=cy-ay,D=dx*ey-dy*ex;
      if(Math.abs(D)<1e-10)return;
      const i0=Math.max(0,Math.ceil(Math.min(ax,bx,cx))),i1=Math.min(w-1,Math.floor(Math.max(ax,bx,cx)));
      const j0=Math.max(0,Math.ceil(Math.min(ay,by,cy))),j1=Math.min(h-1,Math.floor(Math.max(ay,by,cy)));
      const za=base[a*3+2],zd=base[b*3+2]-za,ze=base[c*3+2]-za;
      const du=ey/D,dv=-dy/D;
      for(let j=j0;j<=j1;j++){
        let u=((i0-ax)*ey-(j-ay)*ex)/D,v=((j-ay)*dx-(i0-ax)*dy)/D;
        for(let i=i0,n=j*w+i0;i<=i1;i++,n++,u+=du,v+=dv){
          if(u>=-1e-6&&v>=-1e-6&&u+v<=1.000001)data[n]=Math.round((za+u*zd+v*ze-minimum)*255/range);
        }
      }
    }
    for(let j=1;j<rows;j++)for(let i=1;i<cols;i++){
      const n=j*cols+i;
      triangle(n-cols-1,n-cols,n);triangle(n-cols-1,n,n-1);
    }
  }else for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const p=unprojectSurface(x+i*step,y+j*step),z=terrainHeight(p.x,p.y);
    data[j*w+i]=Math.round(clamp((z-minimum)/range,0,1)*255);
  }
  blurHeightSamples(data,w,h,workspace);
  const heightAt=(px,py)=>{
    const u=clamp((px-x)/step,0,w-1),v=clamp((py-y)/step,0,h-1);
    const i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j;
    const at=(xx,yy)=>data[clamp(yy,0,h-1)*w+clamp(xx,0,w-1)];
    return minimum+(at(i,j)*(1-a)*(1-b)+at(i+1,j)*a*(1-b)+at(i,j+1)*(1-a)*b+at(i+1,j+1)*a*b)*range/255;
  };
  return {x,y,w,h,step,minimum,range,data,heightAt};
}