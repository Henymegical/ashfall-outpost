const KEY='ashfall-render-effects-v1';
export const GRAPHICS_DEFAULTS=Object.freeze({lights:true,starShadows:true,caveShadows:true,particles:true,bloom:false,grade:false,grain:false,vignette:true,cameraLock:false});
export const SHADER_OPTIONS=Object.freeze(['bloom','grade','grain']);
export function createGraphicsSettings(storage){
 const state={...GRAPHICS_DEFAULTS},listeners=new Set();let revision=0;
 try{const saved=JSON.parse(storage?.getItem(KEY)??'null');for(const k of Object.keys(state))if(typeof saved?.[k]==='boolean')state[k]=saved[k];}catch{}
 const notify=()=>{revision++;try{storage?.setItem(KEY,JSON.stringify(state));}catch{}for(const listener of listeners)listener(state);};
 return {
   get revision(){return revision;},get state(){return state;},
   enabled(k){return Boolean(state[k]);},
   set(k,value){if(!(k in GRAPHICS_DEFAULTS)||state[k]===Boolean(value))return;state[k]=Boolean(value);notify();},
   reset({preserveCamera=false}={}){for(const k of Object.keys(state))if(!preserveCamera||k!=='cameraLock')state[k]=GRAPHICS_DEFAULTS[k];notify();},
   subscribe(listener){listeners.add(listener);listener(state);return ()=>listeners.delete(listener);},
   get shaderActive(){return SHADER_OPTIONS.some(k=>state[k]);}
 };
}
let storage;try{if(typeof window!=='undefined')storage=window.localStorage;}catch{}
export const graphicsSettings=createGraphicsSettings(storage);
