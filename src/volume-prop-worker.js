import {syncVolumeTerrainWorker} from './volume-terrain-sync.js';
import {volumeSurfaceProps} from '../shared/simulation/volume-surface.js';
const state={world:null,epoch:-1};
self.onmessage=({data})=>{
 try{
  const world=syncVolumeTerrainWorker(state,data);
  const start=performance.now(),props=volumeSurfaceProps(world,data.position,new Map(data.overrides),data.radius);
  self.postMessage({token:data.token,revision:data.revision,epoch:state.epoch,props,ms:performance.now()-start});
 }catch(error){self.postMessage({token:data.token,revision:data.revision,epoch:data.epoch,error:String(error)});}
};
