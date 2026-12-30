import {surveyCave} from '../shared/simulation/cave-layout.js';
import {caveDistanceField,computeCaveGroundPatch} from './cave-visual.js';

// Pure CPU preparation while a mining action is running. Nothing in this
// worker changes actual collision, resources, save state or the live texture.
self.onmessage=({data})=>{
 const start=performance.now(),{id,token,version,seed,sector,map,config,changed,pixels}=data;
 try{
  const layout=surveyCave(sector,seed);
  const g={...config,pixels,distance:caveDistanceField(map,config.tile),material:{...config.material,layout:{...layout,grid:map},basePixels:pixels}};
  const r=computeCaveGroundPatch(layout,map,g,changed),width=(r.right-r.left)*4,low=new Uint8ClampedArray(width*(r.bottom-r.top));
  for(let j=r.top;j<r.bottom;j++)low.set(pixels.subarray((j*g.bw+r.left)*4,(j*g.bw+r.right)*4),(j-r.top)*width);
  const {a,b,w,h,left,top,right,bottom,profile}=r;
  self.postMessage({id,token,version,result:{a,b,w,h,left,top,right,bottom,low,data:r.data,profile,workerMs:performance.now()-start}},[low.buffer,r.data.buffer]);
 }catch(error){self.postMessage({id,token,version,error:String(error)});}
};
