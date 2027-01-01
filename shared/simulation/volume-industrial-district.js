import {vlength,vsub} from './planet-volume.js';
import {volumeIndustrialPressure} from './surface-ecology.js';
export const VOLUME_DISTRICT_RADIUS=280;
const distance=(a,b)=>vlength(vsub(a,b));
const valid=p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite);
// Actual active structures, not an arbitrary number of owned machines.
// Keep the peak local disturbance point, not the midpoint between two
// disconnected factories. The candidate scan is capped independently of
// total belt or storage count and only run at a low cadence by the match.
export function chooseVolumeRaidDistrict(sites,core){
 if(!valid(core))return null;
 const buckets=new Map(),cell=position=>position.map(v=>Math.floor(v/VOLUME_DISTRICT_RADIUS)),key=a=>a.join(':');
 for(const site of sites){if(!valid(site.position)||typeof site.id!=='string'||!(site.unit?.hp>0))continue;
  const weight=Math.max(0,Number(site.weight??volumeIndustrialPressure([site.unit]).active)||0);if(!weight)continue;
  const coords=cell(site.position),id=key(coords),node={...site,weight};let b=buckets.get(id);
  if(!b){b={coords,sites:[],weight:0,representative:null};buckets.set(id,b);}
  b.sites.push(node);b.weight+=weight;const rep=b.representative;if(!rep||weight>rep.weight||weight===rep.weight&&site.id<rep.id)b.representative=node;
 }
 // Aggregate all work, but evaluate at most 128 occupied spatial cells.
 // Each candidate scans only its 27 adjacent cells, not all machines.
 let best=null;const candidates=[...buckets.values()].sort((a,b)=>b.weight-a.weight||a.representative.id.localeCompare(b.representative.id)).slice(0,128);
 for(const b of candidates){const site=b.representative,[x,y,z]=b.coords;let score=0,count=0;
  for(let dz=-1;dz<=1;dz++)for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const other=buckets.get(key([x+dx,y+dy,z+dz]));if(!other)continue;for(const s of other.sites)if(distance(site.position,s.position)<=VOLUME_DISTRICT_RADIUS){score+=s.weight;count++;}}
  if(!best||score>best.score+1e-8||Math.abs(score-best.score)<1e-8&&site.id<best.id)best={id:site.id,position:[...site.position],score,count};
 }
 // An industrial cluster inside the ordinary base is still one district:
 // preserve the familiar core-centered encounter and avoid spawn overlap.
 if(!best||distance(core,best.position)<380)return {id:'core',position:[...core],score:best?.score??0,count:best?.count??0,remote:false};
 return {...best,remote:true};
}
export function normalizeVolumeRaidDistrict(raw){
 if(!raw||typeof raw.id!=='string'||raw.id.length>64||!valid(raw.position)||!Number.isFinite(raw.score)||!Number.isSafeInteger(raw.count))return null;
 return {id:raw.id,position:[...raw.position],score:Math.max(0,Math.min(20000,raw.score)),count:Math.max(0,Math.min(10000,raw.count)),remote:raw.remote===true};
}
