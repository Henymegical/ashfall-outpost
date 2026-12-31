import {cameraSettings} from './projection.js';
// Passive shared cache. The full-bake worker imports the material code too;
// keeping worker construction out of this module avoids a recursive worker
// bundle while leaving the exact same pure sampler on both sides.
const MAX_BYTES=64*1024*1024;
let ready=null;
export function caveRegionKey(layout,map,yaw=cameraSettings.yaw){
 let visualSeed=0;for(const row of map)for(const ch of row)visualSeed=(Math.imul(visualSeed,31)+ch.charCodeAt(0))|0;
 const profile=layout.passage?[layout.upper,layout.lower].flatMap(a=>[-21,0,21].flatMap(dx=>[-12,0,12,72].map(dy=>Math.round(layout.relief.height(a.x+dx,a.y+dy)*1000)))).join(','):'native';
 return [layout.seed??'legacy',layout.sector,layout.passage?'p':'c',visualSeed,profile,yaw].join(':');
}
export function stashPreparedCaveRegion(data){
 const r=data?.result,p=r?.plan;if(!p||!(r.basePixels instanceof Uint8ClampedArray)||!(r.finePixels instanceof Uint8ClampedArray)||r.basePixels.length!==p.bw*p.bh*4||r.finePixels.length!==p.w*p.h*4||r.basePixels.byteLength+r.finePixels.byteLength>MAX_BYTES)return false;
 ready={key:data.key,...data.result,workerMs:data.workerMs};return true;
}
export function preparedCaveRegionStatus(){return {key:ready?.key??null,bytes:ready?ready.basePixels.byteLength+ready.finePixels.byteLength:0};}
export function takePreparedCaveRegion(layout,map,plan){
 const key=caveRegionKey(layout,map,plan.yaw);if(ready?.key!==key)return null;
 const result=ready;ready=null;
 if(result.plan.w!==plan.w||result.plan.h!==plan.h||result.plan.bw!==plan.bw||result.plan.bh!==plan.bh||result.plan.visualSeed!==plan.visualSeed||result.plan.x0!==plan.x0||result.plan.y0!==plan.y0)return null;
 return result;
}
