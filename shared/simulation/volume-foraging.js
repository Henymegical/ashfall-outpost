import {localPlanetCells,chartRadial} from './planet-sphere.js';
import {canonicalVolumeCell,volumeUnitCenter,VOLUME_GRID_SIZE,VOLUME_GRID_CELL} from './volume-grid.js';
import {vlength,vsub} from './planet-volume.js';
import {propId} from './world.js';
const distance=(a,b)=>vlength(vsub(a,b));
// A grazer browses plants in her own local habitat. The spherical cell
// lookup works across chart seams and never scans all loaded flora.
export function chooseVolumeForageSite(match,e,{avoid=null,territory=105,lineClear=()=>true}={}){
 const candidates=[],seen=new Set(),w=match.volumeWorld,origin=e.actor.position;
 for(const {face,i,j} of localPlanetCells(e.home,{cell:VOLUME_GRID_CELL,span:territory+70,size:VOLUME_GRID_SIZE})){
  const cell=canonicalVolumeCell(chartRadial(face,(i+.5)*VOLUME_GRID_CELL,(j+.5)*VOLUME_GRID_CELL,VOLUME_GRID_SIZE)),id=propId({...cell,kind:'tree'});
  if(seen.has(id))continue;seen.add(id);
  const plant=match.natureById.get(id);if(!plant||plant.hp<=0)continue;
  const point=volumeUnitCenter(w,plant);if(!point||distance(point,e.home)>territory+25||!lineClear(origin,point))continue;
  candidates.push({id,point,score:distance(origin,point)+(id===avoid?200:0)});
 }
 return candidates.sort((a,b)=>a.score-b.score||a.id.localeCompare(b.id))[0]??null;
}
