import {createPlanetVolume} from '../shared/simulation/planet-volume.js';
import {buildLampShadowMask} from './volume-lamp-shadow.js';
let world=null;
self.onmessage=({data})=>{const {token,key,seed,raw,request}=data;try{if(raw||!world)world=createPlanetVolume(seed,raw??{});const started=performance.now(),mask=buildLampShadowMask(world,request);self.postMessage({token,key,mask,ms:performance.now()-started},[mask.pixels.buffer]);}catch(error){self.postMessage({token,key,error:String(error?.message??error)});}};
