import {createRoomTrial} from '../shared/simulation/cave-events.js';
// Each depth keeps its own mined veins, map and defeated creatures. Older saves
// store only the original level; normalize them to the new structure in place.
function decode(raw={}){return {kills:new Set(raw.kills??[]),visited:new Set(raw.visited??[]),depleted:new Set(raw.depleted??[]),roomEvents:new Set(Array.isArray(raw.roomEvents)?raw.roomEvents:[]),roomTrial:createRoomTrial(Array.isArray(raw.trialReady)?raw.trialReady:[])};}
export function loadCaveProgress(data={}){
 const levels={};
 for(const n of [1,2,3])if(data.caveLevels?.[n])levels[n]=decode(data.caveLevels[n]);
 if(!levels[1])levels[1]=decode(data);
 return levels;
}
export function encodeCaveProgress(levels){return Object.fromEntries(Object.entries(levels).map(([n,p])=>[n,{kills:[...p.kills],visited:[...p.visited],depleted:[...p.depleted],roomEvents:[...(p.roomEvents??[])],trialReady:[...(p.roomTrial?.ready??[])]}]));}
export function selectCaveProgress(base,sector){
 const exp=base.expedition;
 exp.levels??={1:{kills:exp.kills,visited:exp.visited,depleted:base.depletedCaveVeins,roomEvents:new Set()}};
 const progress=exp.levels[sector]??=decode();
 progress.roomEvents??=new Set();progress.roomTrial??=createRoomTrial();progress.roomTrial.active=null;exp.roomTrial=progress.roomTrial;exp.roomEvents=progress.roomEvents;exp.sector=sector;exp.kills=progress.kills;exp.visited=progress.visited;base.depletedCaveVeins=progress.depleted;
 return progress;
}
