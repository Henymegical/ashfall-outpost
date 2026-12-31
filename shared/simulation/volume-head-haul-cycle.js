import {vadd,vnorm,vscale,vsub,vlength} from './planet-volume.js';
import {advanceVolumeHaul,VOLUME_HAUL_RAW,VOLUME_HAUL_CAPACITY} from './volume-haul-line.js';
import {advanceUndergroundHead} from './volume-underground-head.js';
const amount=n=>Number.isSafeInteger(n)&&n>0?n:0;
const total=b=>VOLUME_HAUL_RAW.reduce((n,k)=>n+amount(b?.[k]),0);
// An installed lower station, not an imaginary player, transfers its own real
// bounded cutter output into the parked basket. The normal physical capsule
// remains responsible for travel, obstruction, local power and backpressure.
export function advanceHeadHaulCycle(world,route,capsule,head,upperBuffer,dt,{powered=true,revision=0,witness=true}={}){
 const dock=vadd(head.base,vscale(vnorm(head.base),15));if(vlength(vsub(dock,route.lower))>48)return {error:'head-outside-lower-landing'};
 const haul=advanceVolumeHaul(world,route,capsule,dt,{powered,revision,upperBuffer,bufferCapacity:8});
 const cut=advanceUndergroundHead(world,head,dt,{powered,pathReady:!capsule.blocked,witness});
 let loaded=0;
 if(head.enabled&&powered&&!capsule.blocked){
  if(capsule.mode==='upper'&&total(capsule.cargo)===0&&total(head.buffer)>0)capsule.mode='down';
  if(capsule.mode==='lower'){
   let free=VOLUME_HAUL_CAPACITY-total(capsule.cargo);for(const k of VOLUME_HAUL_RAW){const n=Math.min(free,amount(head.buffer[k]));if(n){const availableTag=Math.min(n,amount(head.witness?.[k])),tagged=witness?availableTag:0;head.witness??={};head.witness[k]=Math.max(0,amount(head.witness[k])-availableTag);if(!head.witness[k])delete head.witness[k];capsule.autoCargo??={};if(tagged)capsule.autoCargo[k]=(capsule.autoCargo[k]??0)+tagged;head.buffer[k]-=n;capsule.cargo[k]=(capsule.cargo[k]??0)+n;loaded+=n;free-=n;}}
   if(total(capsule.cargo)>0)capsule.mode='up';
  }
 }
 return {haul,cut,loaded};
}
