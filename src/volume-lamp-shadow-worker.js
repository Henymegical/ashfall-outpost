import {syncVolumeTerrainWorker} from './volume-terrain-sync.js';
import {buildLampShadowMask} from './volume-lamp-shadow.js';
const state={world:null,epoch:-1};
self.onmessage=({data})=>{const {token,key,request}=data;try{const world=syncVolumeTerrainWorker(state,data),started=performance.now(),mask=buildLampShadowMask(world,request);self.postMessage({token,key,epoch:state.epoch,mask,ms:performance.now()-started},[mask.pixels.buffer]);}catch(error){self.postMessage({token,key,epoch:data.epoch,error:String(error?.message??error)});}};
