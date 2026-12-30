import {centerOf,TILE} from './cave-layout.js';

export const SAMPLE_RANGE=55;
export const SAMPLE_STAGES=Object.freeze(['available','carried','delivered','installed','open']);
export const makeExpedition=()=>({stage:'available',carrier:null});
// Seeded worlds have no quest gate. The legacy state machine is retained only
// for compatibility/testing of old payloads; the normal game starts exploring.
export const makeExploration=()=>({stage:'open',carrier:null});
export const restoreExploration=()=>makeExploration();
export const technologyOpen=state=>state?.stage==='open'||state?.stage==='installed';
// Older saves have no field. A save taken underground is reloaded on the
// surface, so an undelivered sample must return to the cave, never be credited.
export function restoreExpedition(saved){
  const stage=saved?.stage;
  return {stage:stage==='delivered'||stage==='installed'?stage:'available',carrier:null};
}
const siteCache=new WeakMap();
export function sampleSite(layout){
  if(siteCache.has(layout))return siteCache.get(layout);
  const {grid,rooms,exit}=layout;
  const room=rooms[Math.min(2,rooms.length-1)];
  if(!room)return null;
  // Use an ordinary walkable cell within the third room, never a vent,
  // mineable obstacle, or exit. The original seed and vein IDs stay intact.
  const candidates=[];
  for(let y=0;y<grid.length;y++)for(let x=0;x<grid[y].length;x++){
    if(grid[y][x]!=='.')continue;
    const p=centerOf(x,y);
    if(!layout.open(p.x,p.y,25)||Math.hypot(p.x-exit.x,p.y-exit.y)<TILE*3)continue;
    const cost=Math.hypot(x-(room.x+1),y-room.y);
    candidates.push({...p,id:y*grid[y].length+x,cost});
  }
  candidates.sort((a,b)=>a.cost-b.cost||a.id-b.id);
  const site=candidates[0]??null;siteCache.set(layout,site);return site;
}
export function claimSample(state,player,site){
  if(state.stage!=='available')return 'sample-unavailable';
  if(!site||player.zone!=='cave'||Math.hypot(player.x-site.x,player.y-site.y)>SAMPLE_RANGE)return 'out-of-range';
  state.stage='carried';state.carrier=player.id;return null;
}
export function finishSampleTrip(state,id,safe){
  if(state.stage!=='carried'||state.carrier!==id)return false;
  state.stage=safe?'delivered':'available';state.carrier=null;return true;
}
export function installSample(state){
  if(state.stage!=='delivered')return false;
  state.stage='installed';return true;
}
export const scannerBonus=state=>state?.stage==='installed'?1.5:0;
