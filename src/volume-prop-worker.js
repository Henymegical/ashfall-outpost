import {createPlanetVolume} from '../shared/simulation/planet-volume.js';
import {volumeSurfaceProps} from '../shared/simulation/volume-surface.js';
let world=null,revision=-1;
self.onmessage=({data})=>{
 try{
  if(!world||world.seed!==data.seed||revision!==data.revision){world=createPlanetVolume(data.seed,data.raw);revision=data.revision;}
  const start=performance.now(),props=volumeSurfaceProps(world,data.position,new Map(data.overrides),data.radius);
  self.postMessage({token:data.token,props,ms:performance.now()-start});
 }catch(error){self.postMessage({token:data.token,error:String(error)});}
};
