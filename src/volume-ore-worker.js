import {createPlanetVolume} from '../shared/simulation/planet-volume.js';
import {volumeOreGeometry} from './volume-ore-geometry.js';
let world=null,epoch=-1;
self.onmessage=({data})=>{
 try{
  if(!world||world.seed!==data.seed||epoch!==data.epoch){world=createPlanetVolume(data.seed,data.raw);epoch=data.epoch;}
  const start=performance.now(),results=data.cells.map(({key,cell})=>({key,geometry:volumeOreGeometry(world,cell)}));
  self.postMessage({token:data.token,epoch,results,ms:performance.now()-start},results.flatMap(r=>r.geometry?[r.geometry.vertices.buffer]:[]));
 }catch(error){self.postMessage({token:data.token,epoch,error:String(error)});}
};
