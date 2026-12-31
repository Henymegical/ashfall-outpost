import {surveyCave,TILE,centerOf} from '../shared/simulation/cave-layout.js';
import {excavationOpen} from '../shared/simulation/cave-excavation.js';
import {freightStation} from '../shared/simulation/freight.js';
import {stepCaveIndustry,createCaveIndustry} from '../shared/simulation/cave-industry.js';
import {refreshExcavatedWalls} from './cave-visual.js';

// Solo uses exactly the authoritative industry model, including vacant
// floors. Only the currently visible cave receives a material texture patch.
export function advanceSoloCaveIndustry(base,dt){
 const levels=base.expedition?.levels;if(!levels)return;
 const station=freightStation(base.units??[]),active=base.journey?base.journey.view?.zone==='cave'?base.journey.view:null:base.scene.get('Cave');
 const cache=base.industryLayouts??=new Map();
 let changed=false;
 for(const [key,progress] of Object.entries(levels)){
   progress.industry??=createCaveIndustry();
   if(!progress.industry.probes.length&&!progress.industry.carriers?.length)continue;
   const sector=Number(key),live=active?.sys.isActive()&&active.layout?.sector===sector;
   let layout,veins,entry;
   if(live){layout=active.layout;veins=active.veins;}
   else{
     entry=cache.get(sector);
     if(!entry||entry.layout.seed!==base.seed||entry.size!==progress.depleted.size){
       layout=entry?.layout?.seed===base.seed?entry.layout:surveyCave(sector,base.seed);
       excavationOpen(layout,progress.depleted);
       veins=[];for(let y=0;y<layout.grid.length;y++)for(let x=0;x<layout.grid[0].length;x++){
         const id=y*layout.grid[0].length+x;if(layout.grid[y][x]==='c'&&!progress.depleted.has(id))veins.push({...centerOf(x,y),id});
       }
       entry={layout,veins,size:progress.depleted.size};cache.set(sector,entry);
     }
     layout=entry.layout;veins=entry.veins;
   }
   const before=progress.industry.carriers?.map(c=>c.id+':'+c.count+':'+c.returning).join(','),probesBefore=progress.industry.probes.map(p=>p.id+':'+p.targetId+':'+(p.relocation?.targetId??'')).join(',');
   const removed=stepCaveIndustry(station,layout,progress.industry,veins,dt);
   if(before!==progress.industry.carriers.map(c=>c.id+':'+c.count+':'+c.returning).join(',')||probesBefore!==progress.industry.probes.map(p=>p.id+':'+p.targetId+':'+(p.relocation?.targetId??'')).join(','))changed=true;
   if(removed.length){
     for(const id of removed)progress.depleted.add(id);
     if(live){active.depleted=progress.depleted;refreshExcavatedWalls(active);}
     else entry.size=progress.depleted.size;
     changed=true;
   }
 }
 if(changed)base.saveProgress?.();
}
