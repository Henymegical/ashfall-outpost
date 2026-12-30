import {createCaveIndustry,serializeCaveIndustry} from '../shared/simulation/cave-industry.js';
import {remapLegacyCaveId,CAVE_GEOMETRY_VERSION} from '../shared/simulation/cave-layout.js';
import {MAX_CAVE_SECTOR} from '../shared/simulation/cave-sector.js';
import {createRoomTrial} from '../shared/simulation/cave-events.js';
// Each depth keeps its own mined veins, map and defeated creatures. Older saves
// store only the original level; normalize them to the new structure in place.
function decode(raw={}){return {geometryVersion:raw.geometryVersion??1,kills:new Set(raw.kills??[]),visited:new Set(raw.visited??[]),depleted:new Set(raw.depleted??[]),roomEvents:new Set(Array.isArray(raw.roomEvents)?raw.roomEvents:[]),roomTrial:createRoomTrial(Array.isArray(raw.trialReady)?raw.trialReady:[]),industry:createCaveIndustry(raw.industry)};}
export function loadCaveProgress(data={}){
 const levels={};
 for(let n=1;n<=MAX_CAVE_SECTOR;n++)if(data.caveLevels?.[n])levels[n]=decode(data.caveLevels[n]);
 if(!levels[1])levels[1]=decode(data);
 return levels;
}
export function encodeCaveProgress(levels){return Object.fromEntries(Object.entries(levels).map(([n,p])=>[n,{geometryVersion:p.geometryVersion??1,kills:[...p.kills],visited:[...p.visited],depleted:[...p.depleted],roomEvents:[...(p.roomEvents??[])],trialReady:[...(p.roomTrial?.ready??[])],industry:serializeCaveIndustry(p.industry)}]));}
export function selectCaveProgress(base,sector){
 const exp=base.expedition;
 exp.levels??={1:{kills:exp.kills,visited:exp.visited,depleted:base.depletedCaveVeins,roomEvents:new Set()}};
 const progress=exp.levels[sector]??=decode();
 progress.roomEvents??=new Set();progress.roomTrial??=createRoomTrial();progress.industry??=createCaveIndustry();progress.roomTrial.active=null;exp.roomTrial=progress.roomTrial;exp.roomEvents=progress.roomEvents;exp.sector=sector;exp.kills=progress.kills;exp.visited=progress.visited;base.depletedCaveVeins=progress.depleted;
 return progress;
}

// Existing solo saves used 36×28 tile IDs. Translate only these geometry
// references; room indices, defeated creatures, claims and carried cargo
// retain their old identity. Upgrade each floor lazily, once, at entry.
export function migrateCaveProgress(progress,layout){
 if(!layout.padding||progress.geometryVersion===CAVE_GEOMETRY_VERSION)return false;
 for(const key of ['visited','depleted']){
  const values=[...(progress[key]??[])].map(id=>remapLegacyCaveId(id,layout.padding)).filter(id=>id!==null);
  const set=progress[key]??=new Set();set.clear();for(const id of values)set.add(id);
 }
 progress.geometryVersion=CAVE_GEOMETRY_VERSION;return true;
}
