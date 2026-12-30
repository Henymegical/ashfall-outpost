import {createTerrain,useTerrain} from '../shared/simulation/terrain.js';
import {surfaceMaterialPlan,paintSurfaceCanvas} from './surface-material-bake.js';
let terrain=null;
self.onmessage=({data})=>{
 const start=performance.now(),{token,seed,width,height,chunk}=data;
 try{
  if(!terrain||terrain.seed!==seed){terrain=createTerrain(seed);useTerrain(terrain);}
  if(terrain.width!==width||terrain.height!==height)throw Error('World dimensions changed');
  const plan=surfaceMaterialPlan(seed,width,height,chunk);
  const canvas=new OffscreenCanvas(plan.width,plan.height),ctx=canvas.getContext('2d',{alpha:true,willReadFrequently:true});
  if(!ctx)throw Error('Offscreen 2d canvas unavailable');
  paintSurfaceCanvas(ctx,plan);const pixels=ctx.getImageData(0,0,plan.width,plan.height).data;
  self.postMessage({token,key:plan.key,plan,pixels,workerMs:performance.now()-start},[pixels.buffer]);
 }catch(error){self.postMessage({token,error:String(error)});}
};
