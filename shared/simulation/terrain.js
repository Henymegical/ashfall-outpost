import { project, unproject } from './projection.js';

// One deterministic surface, used by server, solo and cooperative renderer.
// Coordinates x/y stay horizontal world coordinates; z is ground elevation.
export const TERRAIN_STEP=32;
export const MIN_HEIGHT=-72,MAX_HEIGHT=96;
export const CAVE_MOUTH=Object.freeze({x:768,y:736,w:64,h:32,kind:'cave'});
export const RELIEF_DEPOSITS=Object.freeze([{x:1856,y:288,w:96,h:96,kind:'deposit'},{x:384,y:1536,w:96,h:96,kind:'deposit'}]);
export const RELIEF_REGIONS=Object.freeze([
  {name:'Западная низина',x0:112,y0:1152,x1:592,y1:1728,z:-72,ramp:192,corner:122,warp:26},
  {name:'Северное плато',x0:944,y0:416,x1:1296,y1:608,z:72,ramp:192,corner:88,warp:21},
  {name:'Высокий хребет',x0:1512,y0:112,x1:2192,y1:848,z:96,ramp:224,corner:148,warp:30},
  {name:'Южная терраса',x0:1280,y0:1472,x1:1920,y1:1792,z:64,ramp:192,corner:128,warp:27},
  {name:'Провал пещеры',x0:768,y0:704,x1:832,y1:768,z:-48,ramp:128,corner:24,warp:5},
]);

function nodeElevation(x,y){
  let high=0,low=0;
  for(const [index,r] of RELIEF_REGIONS.entries()){
    // Smooth domain warp + rounded-box distance leaves broad flat building
    // pads, but the coastline of each terrace is curved and irregular.
    const cx=(r.x0+r.x1)/2,cy=(r.y0+r.y1)/2,hx=(r.x1-r.x0)/2,hy=(r.y1-r.y0)/2;
    const phase=index*2.7,w=r.warp;
    const px=x+w*(.62*Math.sin(y*.010+phase)+.38*Math.sin((x+y)*.006-phase));
    const py=y+w*(.60*Math.sin(x*.009-phase)+.40*Math.sin((x-y)*.007+phase));
    const radius=Math.min(r.corner,hx,hy);
    const qx=Math.abs(px-cx)-(hx-radius),qy=Math.abs(py-cy)-(hy-radius);
    const distance=Math.hypot(Math.max(qx,0),Math.max(qy,0))+Math.min(Math.max(qx,qy),0)-radius;
    const falloff=Math.max(0,1-Math.max(0,distance)/r.ramp);
    const z=r.z*falloff;
    if(z>high)high=z;
    if(z<low)low=z;
  }
  return high+low;
}
// Precompute vertex heights once; geometry is piecewise planar over the
// same triangles that the renderer draws, so picking and height agree.
const columns=2240/TERRAIN_STEP+1,rows=1920/TERRAIN_STEP+1;
const heights=Array.from({length:rows},(_,j)=>Array.from({length:columns},(_,i)=>nodeElevation(i*TERRAIN_STEP,j*TERRAIN_STEP)));
const at=(i,j)=>heights[j]?.[i]??nodeElevation(i*TERRAIN_STEP,j*TERRAIN_STEP);

export function terrainHeight(x,y){
  const u=x/TERRAIN_STEP,v=y/TERRAIN_STEP,i=Math.floor(u),j=Math.floor(v),fx=u-i,fy=v-j;
  const a=at(i,j),b=at(i+1,j),c=at(i+1,j+1),d=at(i,j+1);
  // Diagonal runs from top-left a to bottom-right c.
  return fx>=fy?a+(b-a)*fx+(c-b)*fy:a+(d-a)*fy+(c-d)*fx;
}
export function projectSurface(x,y,above=0){
  const p=project(x,y);
  return {x:p.x,y:p.y-terrainHeight(x,y)-above};
}
export function unprojectSurface(screenX,screenY){
  // Along this screen ray the terrain slope is bounded; one intersection.
  // Solve z=height(unproject(screenX,screenY+z)) by bisection.
  let lo=MIN_HEIGHT-8,hi=MAX_HEIGHT+8;
  for(let n=0;n<26;n++){
    const z=(lo+hi)/2,p=unproject(screenX,screenY+z),h=terrainHeight(p.x,p.y);
    if(h>z)lo=z;else hi=z;
  }
  const p=unproject(screenX,screenY+(lo+hi)/2);
  const snap=v=>Math.abs(v-Math.round(v))<1e-5?Math.round(v):v;
  return {x:snap(p.x),y:snap(p.y)};
}
export function surfaceGrade(x,y,dx,dy){
  const d=unproject(dx,dy),len=Math.hypot(d.x,d.y);
  if(!len)return 0;
  const hx=(terrainHeight(x+1,y)-terrainHeight(x-1,y))/2,hy=(terrainHeight(x,y+1)-terrainHeight(x,y-1))/2;
  return (hx*d.x+hy*d.y)/len;
}
export function surfaceDirection(x,y,dx,dy){
  // Invert the local projection derivative. WASD still moves in screen
  // directions on a ramp instead of veering with the terrain.
  const c=Math.cos(-Math.PI/6),s=Math.sin(-Math.PI/6),tilt=Math.SQRT1_2;
  const hx=(terrainHeight(x+1,y)-terrainHeight(x-1,y))/2;
  const hy=(terrainHeight(x,y+1)-terrainHeight(x,y-1))/2;
  const a=c,b=-s,d=s*tilt-hx,e=c*tilt-hy,det=a*e-b*d;
  if(Math.abs(det)<.1)return unproject(dx,dy);
  const result={x:(e*dx-b*dy)/det,y:(-d*dx+a*dy)/det};
  const len=Math.hypot(result.x,result.y),max=1.75*Math.hypot(dx,dy);
  if(len>max&&len>0){result.x*=max/len;result.y*=max/len;}
  // Incline affects actual speed in the shared simulation and prediction;
  // uphill steps feel heavier, downhill gives a small natural gain.
  const travel=Math.hypot(result.x,result.y);
  const grade=travel?(hx*result.x+hy*result.y)/travel:0;
  const speed=grade>=0?1-Math.min(.29,grade*.75):1+Math.min(.11,-grade*.28);
  result.x*=speed;result.y*=speed;
  return result;
}
export function surfaceLine(x,y,x2,y2,spacing=32){
  const n=Math.max(1,Math.ceil(Math.max(Math.abs(x2-x),Math.abs(y2-y))/spacing));
  return Array.from({length:n+1},(_,i)=>projectSurface(x+(x2-x)*i/n,y+(y2-y)*i/n));
}
export function surfaceFootprint(x,y,w,h){
  return [surfaceLine(x,y,x+w,y),surfaceLine(x+w,y,x+w,y+h),surfaceLine(x+w,y+h,x,y+h),surfaceLine(x,y+h,x,y)]
    .flatMap(side=>side.slice(0,-1));
}
export function isLevelFootprint(x,y,w,h){
  const first=terrainHeight(x,y);
  const nx=Math.max(1,Math.ceil(w/32)),ny=Math.max(1,Math.ceil(h/32));
  for(let i=0;i<=nx;i++)for(let j=0;j<=ny;j++)
    if(Math.abs(terrainHeight(x+w*i/nx,y+h*j/ny)-first)>.25)return false;
  return true;
}
export function surfaceBounds(width,height){
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
  for(let x=0;x<=width;x+=TERRAIN_STEP)for(let y=0;y<=height;y+=TERRAIN_STEP){
    const p=projectSurface(x,y);
    left=Math.min(left,p.x);right=Math.max(right,p.x);
    top=Math.min(top,p.y);bottom=Math.max(bottom,p.y);
  }
  return {left,top,right,bottom};
}
export function terrainLineClear(from,to,fromAbove=17,toAbove=12){
  const z0=terrainHeight(from.x,from.y)+fromAbove,z1=terrainHeight(to.x,to.y)+toAbove;
  const d=Math.hypot(to.x-from.x,to.y-from.y),n=Math.max(1,Math.ceil(d/16));
  for(let i=1;i<n;i++){
    const t=i/n,x=from.x+(to.x-from.x)*t,y=from.y+(to.y-from.y)*t;
    if(terrainHeight(x,y)>z0+(z1-z0)*t+1)return false;
  }
  return true;
}
