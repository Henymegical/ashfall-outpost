import {surveyCave} from '../shared/simulation/cave-layout.js';
import {createTerrain} from '../shared/simulation/terrain.js';
import {undergroundFrame} from '../shared/simulation/underground-topology.js';
import {caveRegionKey} from './cave-region-cache.js';
let terrain=null;
import {excavationOpen} from '../shared/simulation/cave-excavation.js';
import {caveExcavationMap} from './cave-excavation-visual.js';
import {caveMaterialPlan,bakeCaveMaterialData} from './cave-visual.js';
import {withYaw} from './projection.js';

self.onmessage=({data})=>{
 const start=performance.now(),{key,token,seed,sector,passage,dug,yaw}=data;
 try{
  if(passage&&(!terrain||terrain.seed!==seed))terrain=createTerrain(seed);
  const layout=passage?undergroundFrame(terrain,'passage',sector).layout:surveyCave(sector,seed);if(!passage)excavationOpen(layout,dug);
  const map=passage?layout.grid:caveExcavationMap(layout);
  if(caveRegionKey(layout,map,yaw)!==key)throw Error('Preparation geometry does not match request');
  const result=withYaw(yaw,()=>{const plan=caveMaterialPlan(layout,map,64);return bakeCaveMaterialData(layout,map,64,plan);});
  self.postMessage({token,key,result,workerMs:performance.now()-start},[result.basePixels.buffer,result.finePixels.buffer]);
 }catch(error){self.postMessage({token,key,error:String(error)});}
};
