import {farVertex,farSampleVertex} from './far-relief.js';
import {shapeSurfaceRelief} from './surface-relief.js';
import {geography,INNER_WIDTH,INNER_HEIGHT,FRONTIER_WIDTH,FRONTIER_HEIGHT,FIRST_FRONTIER_WIDTH,FIRST_FRONTIER_HEIGHT,EXTENDED_WIDTH,EXTENDED_HEIGHT,CONTINENT_WIDTH,CONTINENT_HEIGHT,extendedGeography,remoteGeography} from './geography.js';
import { basis, project, unproject } from './projection.js';

// One deterministic surface, used by server, solo and cooperative renderer.
// Coordinates x/y stay horizontal world coordinates; z is ground elevation.
export const TERRAIN_STEP=32;
export const MIN_HEIGHT=-112,MAX_HEIGHT=136;
export let CAVE_MOUTH=Object.freeze({x:768,y:736,w:64,h:32,kind:'cave'});
export const RELIEF_DEPOSITS=Object.freeze([{x:1856,y:288,w:96,h:96,kind:'deposit'},{x:384,y:1536,w:96,h:96,kind:'deposit'}]);
export const RELIEF_REGIONS=Object.freeze([
  {name:'Западная низина',x0:112,y0:1152,x1:592,y1:1728,z:-72,ramp:192,corner:122,warp:26},
  {name:'Северное плато',x0:944,y0:416,x1:1296,y1:608,z:72,ramp:192,corner:88,warp:21},
  {name:'Высокий хребет',x0:1512,y0:112,x1:2192,y1:848,z:96,ramp:224,corner:148,warp:30},
  {name:'Южная терраса',x0:1280,y0:1472,x1:1920,y1:1792,z:64,ramp:192,corner:128,warp:27},
  {name:'Провал пещеры',x0:768,y0:704,x1:832,y1:768,z:-48,ramp:128,corner:24,warp:5},
]);

function nodeElevation(x,y,regions=RELIEF_REGIONS){
  let high=0,low=0;
  for(const [index,r] of regions.entries()){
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
const columns=INNER_WIDTH/TERRAIN_STEP+1,rows=INNER_HEIGHT/TERRAIN_STEP+1;
export function createTerrain(seed=null,{classicRelief=false,extended=!classicRelief,remote=true}={}){
  const world=seed===null?{seed,regions:RELIEF_REGIONS,mouth:legacyMouth,entry:{x:800,y:800},deposits:RELIEF_DEPOSITS}:geography(seed);
  const heights=Array.from({length:rows},(_,j)=>Array.from({length:columns},(_,i)=>{
    const x=i*32,y=j*32;
    const z=nodeElevation(x,y,world.regions);
    if(seed===null)return z;
    const edge=Math.max(0,820-x,x-1472,720-y,y-1280);
    const phase=seed%541;
    const ripples=4*Math.sin(x/69+phase)*Math.cos(y/78-phase)+2.5*Math.sin((x+y)/42);
    const gradient=Math.abs(z-nodeElevation(x+16,y+16,world.regions));
    const relief=z+ripples*Math.min(1,gradient/4);
    const r=Math.hypot(x-world.entry.x,y-world.entry.y+48);
    const basin=Math.max(0,1-Math.max(0,r-46)/155);
    const altitude=relief*Math.min(1,edge/224);
    return altitude*(1-basin)-40*basin;
  }));
  if(seed!==null){
    // Widen each ore shelf for drill footprints. Then limit both components
    // of the gradient so every azimuth has a unique ray intersection.
    for(const d of world.deposits){
      const i=d.x/32,j=d.y/32,z=heights[j+1][i+1];
      for(let y=j;y<=j+3;y++)for(let x=i;x<=i+3;x++)heights[y][x]=z;
    }
    const limit=(v,adj)=>Math.sign(v)*Math.min(Math.abs(v),Math.max(0,Math.sign(v)*adj+13));
    for(const sign of [1,-1]){
      const row=sign>0?0:rows-1,col=sign>0?0:columns-1;
      for(let j=row;j>=0&&j<rows;j+=sign)for(let i=col;i>=0&&i<columns;i+=sign){
        let v=heights[j][i];
        if(i!==col)v=limit(v,heights[j][i-sign]);
        if(j!==row)v=limit(v,heights[j-sign][i]);
        heights[j][i]=v;
      }
    }
    // Clamp to a Lipschitz envelope around each level pad. Min and max of
    // fields with the same slope bound keep the ray uniquely invertible.
    for(const d of world.deposits){
      const x=d.x/32,y=d.y/32,z=heights[y+1][x+1];
      for(let j=0;j<rows;j++)for(let i=0;i<columns;i++){
        const radius=13*(Math.max(0,x-i,i-x-3)+Math.max(0,y-j,j-y-3));
        heights[j][i]=Math.max(z-radius,Math.min(z+radius,heights[j][i]));
      }
    }
  }
  if(seed===null)return {...world,heights,width:INNER_WIDTH,height:INNER_HEIGHT};
  // Append two independent rings. Preserve the previous terrain's vertices
  // byte-for-byte, including the first 3520 × 3200 frontier.
  function append(base,baseWidth,baseHeight,width,height,regions,deposits){
    const baseCols=baseWidth/TERRAIN_STEP+1,baseRows=baseHeight/TERRAIN_STEP+1;
    const fullCols=width/TERRAIN_STEP+1,fullRows=height/TERRAIN_STEP+1;
    const full=Array.from({length:fullRows},(_,j)=>Array.from({length:fullCols},(_,i)=>{
      if(i<baseCols&&j<baseRows)return base[j][i];
      const x=i*TERRAIN_STEP,y=j*TERRAIN_STEP,edge=Math.max(x-baseWidth,y-baseHeight,0);
      const t=Math.min(1,edge/224),blend=t*t*(3-2*t),old=base[Math.min(baseRows-1,j)][Math.min(baseCols-1,i)],z=nodeElevation(x,y,regions);
      return old*(1-blend)+z*blend;
    }));
    // Keep projection uniquely invertible in all four camera azimuths. Only
    // update new vertices, never re-clamp a saved older terrain section.
    for(const sign of [1,-1,1,-1]){
      const row=sign>0?0:fullRows-1,col=sign>0?0:fullCols-1;
      for(let j=row;j>=0&&j<fullRows;j+=sign)for(let i=col;i>=0&&i<fullCols;i+=sign){
        if(i<baseCols&&j<baseRows)continue;
        let v=full[j][i];
        if(i!==col)v=Math.max(full[j][i-sign]-13,Math.min(full[j][i-sign]+13,v));
        if(j!==row)v=Math.max(full[j-sign][i]-13,Math.min(full[j-sign][i]+13,v));
        full[j][i]=v;
      }
    }
    for(const d of deposits){
      const x=d.x/32,y=d.y/32,z=full[y+1][x+1];
      for(let j=0;j<fullRows;j++)for(let i=0;i<fullCols;i++){
        if(i<baseCols&&j<baseRows)continue;
        const radius=13*(Math.max(0,x-i,i-x-3)+Math.max(0,y-j,j-y-3));
        full[j][i]=Math.max(z-radius,Math.min(z+radius,full[j][i]));
      }
    }
    return full;
  }
  const first=append(heights,INNER_WIDTH,INNER_HEIGHT,FIRST_FRONTIER_WIDTH,FIRST_FRONTIER_HEIGHT,world.frontier.regions.filter(r=>!r.outer),world.frontier.deposits.filter(d=>!d.outer));
  const full=append(first,FIRST_FRONTIER_WIDTH,FIRST_FRONTIER_HEIGHT,FRONTIER_WIDTH,FRONTIER_HEIGHT,world.frontier.regions.filter(r=>r.outer),world.frontier.deposits.filter(d=>d.outer));
  const complete={...world,deposits:[...world.deposits,...world.frontier.deposits],width:FRONTIER_WIDTH,height:FRONTIER_HEIGHT};
  const shaped={...complete,heights:classicRelief?full:shapeSurfaceRelief(complete,full)};
  if(!extended)return shaped;
  const far=extendedGeography(seed),distant=remote?remoteGeography(seed):{sites:[],deposits:[]};
  return {...shaped,width:remote?CONTINENT_WIDTH:EXTENDED_WIDTH,height:remote?CONTINENT_HEIGHT:EXTENDED_HEIGHT,farDeposits:[...far.deposits,...distant.deposits],remoteDeposits:distant.deposits,
    deposits:[...shaped.deposits,...far.deposits],frontier:{...shaped.frontier,sites:[...shaped.frontier.sites,...far.sites,...distant.sites],deposits:[...shaped.frontier.deposits,...far.deposits,...distant.deposits]}};

}
const legacyMouth=CAVE_MOUTH;
export let activeTerrain=createTerrain();
export let CAVE_ENTRY=activeTerrain.entry;
export let worldWidth=activeTerrain.width,worldHeight=activeTerrain.height;
export function useTerrain(world){
  activeTerrain=world;CAVE_MOUTH=world.mouth;CAVE_ENTRY=world.entry;worldWidth=world.width??INNER_WIDTH;worldHeight=world.height??INNER_HEIGHT;
}
// Room updates are synchronous. Restore the caller's world even on failure.
export function withTerrain(world,fn){
  const old=activeTerrain;
  try {useTerrain(world);return fn();}
  finally {useTerrain(old);}
}
const at=(i,j)=>activeTerrain.heights[j]?.[i]??(activeTerrain.seed===null?nodeElevation(i*32,j*32):activeTerrain.farDeposits?farVertex(activeTerrain,i,j):activeTerrain.heights[Math.max(0,Math.min(activeTerrain.heights.length-1,j))][Math.max(0,Math.min(activeTerrain.heights[0].length-1,i))]);

export function terrainHeight(x,y){
  const u=x/TERRAIN_STEP,v=y/TERRAIN_STEP,i=Math.floor(u),j=Math.floor(v),fx=u-i,fy=v-j;
  const a=at(i,j),b=at(i+1,j),c=at(i+1,j+1),d=at(i,j+1);
  // Diagonal runs from top-left a to bottom-right c.
  return fx>=fy?a+(b-a)*fx+(c-b)*fy:a+(d-a)*fy+(c-d)*fx;
}
export function terrainOverviewHeight(x,y){
 if(!activeTerrain.farDeposits)return terrainHeight(x,y);
 const u=x/TERRAIN_STEP,v=y/TERRAIN_STEP,i=Math.floor(u),j=Math.floor(v),fx=u-i,fy=v-j;
 const a=farSampleVertex(activeTerrain,i,j),b=farSampleVertex(activeTerrain,i+1,j),c=farSampleVertex(activeTerrain,i+1,j+1),d=farSampleVertex(activeTerrain,i,j+1);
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
  const {c,s,tilt}=basis();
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
export function isLevelFootprint(x,y,w,h,tolerance=.25){
  const first=terrainHeight(x,y);
  const nx=Math.max(1,Math.ceil(w/32)),ny=Math.max(1,Math.ceil(h/32));
  for(let i=0;i<=nx;i++)for(let j=0;j<=ny;j++)
    if(Math.abs(terrainHeight(x+w*i/nx,y+h*j/ny)-first)>tolerance)return false;
  return true;
}
export function surfaceBounds(width,height){
  // On the streamed continent there is no need to visit a quarter-million
  // distant terrain vertices just to set conservative camera limits.
  if(width>FRONTIER_WIDTH||height>FRONTIER_HEIGHT){
    const points=[project(0,0),project(width,0),project(width,height),project(0,height)];
    return {left:Math.min(...points.map(p=>p.x)),right:Math.max(...points.map(p=>p.x)),top:Math.min(...points.map(p=>p.y))-MAX_HEIGHT,bottom:Math.max(...points.map(p=>p.y))-MIN_HEIGHT};
  }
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
