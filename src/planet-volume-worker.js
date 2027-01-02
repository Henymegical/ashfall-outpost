import {createPlanetVolume} from '../shared/simulation/planet-volume.js';
import {meshVolumeChunk} from '../shared/simulation/planet-volume-mesh.js';
import {volumeCameraGroundChunkIds} from './volume-streaming-ground.js';
let world=null,epoch=-1;
self.onmessage=({data})=>{
 try{
  if(!world||world.seed!==data.seed||epoch!==data.epoch){world=createPlanetVolume(data.seed,data.raw);epoch=data.epoch;}
  const start=performance.now();if(data.camera){const ids=volumeCameraGroundChunkIds(world,data.camera);self.postMessage({token:data.token,epoch,ids,ms:performance.now()-start});return;}const mesh=meshVolumeChunk(world,data.id,{preview:Boolean(data.preview)});
  self.postMessage({token:data.token,id:data.id,epoch,mesh,ms:performance.now()-start},[mesh.positions.buffer,mesh.normals.buffer,mesh.colors.buffer]);
 }catch(error){self.postMessage({token:data.token,id:data.id,epoch:data.epoch,error:String(error)});}
};
