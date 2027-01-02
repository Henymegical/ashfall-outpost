import {syncVolumeTerrainWorker} from './volume-terrain-sync.js';
import {meshVolumeChunk} from '../shared/simulation/planet-volume-mesh.js';
import {volumeCameraGroundChunkIds,volumeCameraCaveChunkIds} from './volume-streaming-ground.js';
const state={world:null,epoch:-1};
self.onmessage=({data})=>{
 try{
  const world=syncVolumeTerrainWorker(state,data),epoch=state.epoch;
  const start=performance.now();if(data.camera){const ids=data.camera.interior?volumeCameraCaveChunkIds(world,data.camera):volumeCameraGroundChunkIds(world,data.camera);self.postMessage({token:data.token,epoch,ids,ms:performance.now()-start});return;}const mesh=meshVolumeChunk(world,data.id,{preview:Boolean(data.preview)});
  self.postMessage({token:data.token,id:data.id,epoch,mesh,ms:performance.now()-start},[mesh.positions.buffer,mesh.normals.buffer,mesh.colors.buffer]);
 }catch(error){self.postMessage({token:data.token,id:data.id,epoch:data.epoch,error:String(error)});}
};
