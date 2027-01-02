import {syncVolumeTerrainWorker} from './volume-terrain-sync.js';
import {volumeOreGeometry} from './volume-ore-geometry.js';
const state={world:null,epoch:-1};
self.onmessage=({data})=>{
 try{
  const world=syncVolumeTerrainWorker(state,data);
  const start=performance.now(),results=data.cells.map(({key,cell})=>({key,geometry:volumeOreGeometry(world,cell)}));
  self.postMessage({token:data.token,revision:data.revision,epoch:state.epoch,results,ms:performance.now()-start},results.flatMap(r=>r.geometry?[r.geometry.vertices.buffer]:[]));
 }catch(error){self.postMessage({token:data.token,revision:data.revision,epoch:data.epoch,error:String(error)});}
};
