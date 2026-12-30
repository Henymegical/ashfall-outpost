import {canStand} from './world.js';
import {mixSeed,randomSource} from './geography.js';
import {terrainLineClear} from './terrain.js';

const profiles=Object.freeze({
 discharge:{name:'Стеклянный разряд',period:6100,radius:49,warning:1450,burst:600,damage:16,color:0xc2b0ee},
 plume:{name:'Пепельный выброс',period:7300,radius:54,warning:1750,burst:950,damage:19,color:0xe0ac81},
});
export const surfaceHazardProfile=h=>profiles[h.kind];
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
export function surfaceHazardSites(terrain,props,finds=[]){
 if(terrain.seed===null)return [];
 const r=randomSource(mixSeed(terrain.seed^0x2a95701c)),sites=[];
 for(const site of terrain.frontier.sites.filter(s=>!s.remote&&['spire','marsh'].includes(s.kind))){
  const kind=site.kind==='spire'?'discharge':'plume',profile=profiles[kind],start=r()*Math.PI*2;
  for(let i=0;i<2;i++){
   let point=null;for(let n=0;n<40;n++){
    const angle=start+i*Math.PI+n*2.399963,reach=85+Math.floor(n/10)*23;
    const p={x:Math.round(site.x+Math.cos(angle)*reach),y:Math.round(site.y+Math.sin(angle)*reach)};
    if(canStand(p.x,p.y,props,25)&&finds.every(f=>distance(f,p)>profile.radius+34)&&sites.every(h=>distance(h,p)>125)){point=p;break;}
   }
   if(point)sites.push({id:`hazard:${site.id}:${i}`,site:site.id,kind,...point,offset:Math.floor(r()*profile.period)});
  }
 }
 return sites;
}
export function surfaceHazardState(hazard,time){
 const profile=profiles[hazard.kind],clock=Math.max(0,time)+hazard.offset,cycle=Math.floor(clock/profile.period),phase=clock%profile.period,safe=profile.period-profile.warning-profile.burst;
 return {cycle,phase:phase<safe?'calm':phase<safe+profile.warning?'warning':'burst',progress:phase<safe?phase/safe:phase<safe+profile.warning?(phase-safe)/profile.warning:(phase-safe-profile.warning)/profile.burst};
}
// Authoritative damage once per burst, even when the frame/tick is very
// short or a player stands on the fissure during the entire eruption.
export function surfaceHazardHit(hazards,player,time,hits){
 if(player.zone&&player.zone!=='surface')return null;
 for(const h of hazards){const profile=profiles[h.kind];if(distance(h,player)>=profile.radius)continue;
  const state=surfaceHazardState(h,time);if(state.phase!=='burst'||hits.get(h.id)===state.cycle||!terrainLineClear(h,player,3,3))continue;
  hits.set(h.id,state.cycle);return {hazard:h,damage:profile.damage};
 }
 return null;
}
