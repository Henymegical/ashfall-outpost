// Each depth keeps its own mined veins, map and defeated creatures. Older saves
// store only the original level; normalize them to the new structure in place.
function decode(raw={}){return {kills:new Set(raw.kills??[]),visited:new Set(raw.visited??[]),depleted:new Set(raw.depleted??[])};}
export function loadCaveProgress(data={}){
 const levels={};
 for(const n of [1,2,3])if(data.caveLevels?.[n])levels[n]=decode(data.caveLevels[n]);
 if(!levels[1])levels[1]=decode(data);
 return levels;
}
export function encodeCaveProgress(levels){return Object.fromEntries(Object.entries(levels).map(([n,p])=>[n,{kills:[...p.kills],visited:[...p.visited],depleted:[...p.depleted]}]));}
export function selectCaveProgress(base,sector){
 const exp=base.expedition;
 exp.levels??={1:{kills:exp.kills,visited:exp.visited,depleted:base.depletedCaveVeins}};
 const progress=exp.levels[sector]??=decode();
 exp.sector=sector;exp.kills=progress.kills;exp.visited=progress.visited;base.depletedCaveVeins=progress.depleted;
 return progress;
}
