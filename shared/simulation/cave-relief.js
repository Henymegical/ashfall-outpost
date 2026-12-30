import {basis,project as flat,unproject as flatUnproject} from './projection.js';
import {mixSeed,randomSource} from './geography.js';

const clamp=(v,limit)=>Math.max(0,Math.min(v,limit));
const smooth=t=>t*t*(3-2*t);

// Same diagonal as groundMesh. A bounded gradient keeps every triangle
// facing the camera, so the floor has a unique inverse even during orbit.
export function createCaveRelief(grid,rooms,exit,seed,sector){
  const width=grid[0].length*64,heightUnits=grid.length*64;
  const cols=width/32+1,rows=heightUnits/32+1;
  const values=new Float32Array(cols*rows);
  const rand=randomSource(mixSeed((seed??5409)^Math.imul(sector,0x793bb)));
  const u=rand()*6.28,v=rand()*6.28;
  const forms=rooms.slice(1).map(({x,y,rx,ry},i)=>({
    x:(x+.5)*64,y:(y+.5)*64,rx:((rx??3)+1)*77,ry:((ry??3)+1)*77,
    rise:(i%2?1:-1)*(24+rand()*19)
  }));
  for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
    const x=i*32,y=j*32;
    let z=13*Math.sin(x/202+u)*Math.cos(y/167+v)+9*Math.sin(y/101+x/171+v)
      +4*Math.cos(x/62-y/77+u)+2*Math.sin(x/37+y/49+v);
    for(const f of forms){
      const d=((x-f.x)/f.rx)**2+((y-f.y)/f.ry)**2;
      if(d<1)z+=f.rise*(1-d)**2;
    }
    const ramp=smooth(clamp((Math.hypot(x-exit.x,y-exit.y)-102)/180,1));
    values[j*cols+i]=Math.max(-54,Math.min(54,z*ramp));
  }
  // Two sweeps of the Manhattan distance transform limit rise to 8 per 32.
  for(const dir of [1,-1]){
    for(let n=0;n<values.length;n++){
      const k=dir>0?n:values.length-1-n;
      if(n%cols)values[k]=Math.min(values[k],values[k-dir]+8);
      if(n>=cols)values[k]=Math.min(values[k],values[k-dir*cols]+8);
    }
  }
  function height(x,y){
    const a=clamp(x,width)/32,b=clamp(y,heightUnits)/32;
    const i=Math.min(cols-2,Math.floor(a)),j=Math.min(rows-2,Math.floor(b));
    const s=a-i,t=b-j,k=j*cols+i;
    return values[k]*(1-Math.max(s,t))+values[k+cols+1]*Math.min(s,t)
      +(s>t?values[k+1]*(s-t):values[k+cols]*(t-s));
  }
  function project(x,y,z=0){
    const p=flat(x,y);p.y-=height(x,y)+z;return p;
  }
  function unproject(x,y){
    const {c,s,tilt}=basis();
    let lo=-55,hi=55;
    for(let n=0;n<24;n++){
      const z=(lo+hi)/2,d=(y+z)/tilt;
      if(height(x*c+d*s,d*c-x*s)>z)lo=z;else hi=z;
    }
    const d=(y+(lo+hi)/2)/tilt;
    return {x:x*c+d*s,y:d*c-x*s};
  }
  return {width,heightUnits,height,project,unproject};
}


// Smoothed local gradient avoids abrupt changes at individual mesh triangles.
function caveGradient(relief,x,y){const r=8;return {x:(relief.height(x+r,y)-relief.height(x-r,y))/(2*r),y:(relief.height(x,y+r)-relief.height(x,y-r))/(2*r)};}
export function caveWorldGrade(relief,x,y,dx,dy){
  const n=Math.hypot(dx,dy);if(!n||!relief)return 0;const g=caveGradient(relief,x,y);return (g.x*dx+g.y*dy)/n;
}
export function caveDirection(relief,x,y,dx,dy){
  if(!relief)return flatUnproject(dx,dy);
  const {c,s,tilt}=basis(),g=caveGradient(relief,x,y),a=c,b=-s,d=s*tilt-g.x,e=c*tilt-g.y,det=a*e-b*d;
  if(Math.abs(det)<.1)return flatUnproject(dx,dy);
  const v={x:(e*dx-b*dy)/det,y:(-d*dx+a*dy)/det},len=Math.hypot(v.x,v.y);
  if(!len)return v;
  const grade=(g.x*v.x+g.y*v.y)/len;
  // Correct projection speed first, then apply a restrained physical grade
  // modifier. Flat terrain and cross-slope travel retain their usual pace.
  const scale=Math.min(1,1.75*Math.hypot(dx,dy)/len)*(grade>=0?1-Math.min(.22,grade*.75):1+Math.min(.08,-grade*.24));
  return {x:v.x*scale,y:v.y*scale};
}
