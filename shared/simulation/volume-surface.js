import {volumeCopperSurvey} from './volume-copper-survey.js';
import {VOLUME_SURFACE_BIOMES,surfaceBiomeAt} from './volume-biome.js';
import {localPlanetCells,chartRadial,stablePlanetHash} from './planet-sphere.js';
import {VOLUME_GRID_SIZE,VOLUME_GRID_CELL,VOLUME_GRID_SPAWN,canonicalVolumeCell,volumeUnitCenter,physicalVolumeGridGround,gridFaceAt,volumeGridToRadial} from './volume-grid.js';
import {planetSurfaceRadius,volumeGeology,volumeClimate,volumeDepth,vscale,vsub,vlength,vnorm,volumeChunkKey,sampleVolumeDensity,volumeIceDistrict,vdot} from './planet-volume.js';

export const VOLUME_PROP_RADIUS=1050,VOLUME_PROP_CELL=96;
const kinds={tree:{hp:2,w:32,h:32},rock:{hp:3,w:32,h:32},crystal:{hp:3,w:32,h:32}};
const id=p=>p.kind+':'+p.x+','+p.y;
const h=(seed,face,i,j)=>stablePlanetHash({face,i,j},seed);
export function volumeSurfaceBiome(radial,seed){
 return surfaceBiomeAt({seed,radius:3072},radial);
}
// A coarse chart cell is deterministic and is shared by many overlapping
// player/building streaming regions. Cache only immutable base candidates;
// overrides and actual edited density still decide whether each prop exists.
const cellCaches=new WeakMap(),MAX_CACHED_SURFACE_CELLS=8192;
export const invalidateVolumeSurfaceCache=world=>cellCaches.delete(world);
// The same immutable base anchor and support sample used by the cache,
// authoritative collision index and client invalidation after excavation.
export function volumeSurfaceSupportPoint(world,p,ground=p.volumeApprox??volumeUnitCenter(world,p)){return ground?vscale(vnorm(ground),vlength(ground)-16):null;}

function surfaceCell(world,a){
 let cache=cellCaches.get(world);if(!cache){cache=new Map();cellCaches.set(world,cache);}
 const index=a.face+':'+a.i+':'+a.j,old=cache.get(index);if(old){cache.delete(index);cache.set(index,old);return old;}
 const n=chartRadial(a.face,(a.i+.5)*VOLUME_PROP_CELL,(a.j+.5)*VOLUME_PROP_CELL,VOLUME_GRID_SIZE),point=vscale(n,planetSurfaceRadius(world,n));
 const result={point,n,entries:null};cache.set(index,result);if(cache.size>MAX_CACHED_SURFACE_CELLS)cache.delete(cache.keys().next().value);return result;
}
function surfaceEntries(world,a,cell){
 if(cell.entries!==null)return cell.entries;const {point,n}=cell,entries=cell.entries=[];
 if(world.entrances.some(m=>vlength(vsub(point,m.surface))<115)||vlength(vsub(point,[0,0,world.radius]))<250)return entries;
 const nearIce=vdot(n,volumeIceDistrict(world).radial)>Math.cos(230/world.radius),seed=h(world.seed,a.face,a.i,a.j),biome=surfaceBiomeAt(world,n),starter=vlength(vsub(point,[0,0,world.radius]))<500,density=VOLUME_SURFACE_BIOMES[biome].density;
 const baseCount=seed%10<4?0:seed%10<9?1:2,extra=(seed>>>8)%100/100,count=starter?baseCount:density<1&&extra>density?0:baseCount+(density>1&&extra<density-1&&baseCount<2?1:0);
 for(let k=0;k<count;k++){
  const rand=h(world.seed^Math.imul(k+1,0x2a88f),a.face,a.i,a.j),innerX=(a.i*3+(rand%3)+.5)*VOLUME_GRID_CELL,innerY=(a.j*3+((rand>>>5)%3)+.5)*VOLUME_GRID_CELL,cell=canonicalVolumeCell(chartRadial(a.face,innerX,innerY,VOLUME_GRID_SIZE));
  if(nearIce){const nAt=volumeGridToRadial(cell.x+16,cell.y+16),surfaceAt=nAt?vscale(nAt,planetSurfaceRadius(world,nAt)-2):null;if(surfaceAt&&volumeGeology(world,surfaceAt)==='ice')continue;}
  const kind=biome==='garden'?(rand%5<4?'tree':'rock'):biome==='crystal'?(rand%4<3?'crystal':'rock'):biome==='salts'?(rand%5<2?'crystal':rand%2?'tree':'rock'):(rand%5<3?'rock':rand%2?'tree':'crystal');
  const p={kind,x:cell.x,y:cell.y,...kinds[kind],volumeGrid:true,volumeNatural:true,biome},ground=volumeUnitCenter(world,p);if(!ground)continue;
  const sample=volumeSurfaceSupportPoint(world,p,ground);entries.push({key:id(p),p,sample,chunk:volumeChunkKey(sample),revision:-1,solid:false});
 }
 // A few low glacial slabs are rooted in actual exposed ice, not generic
 // ore stamps. They add no resource reserve; the density ledger still pays
 // mining, and a slab disappears when its real support is no longer ice.
 if(nearIce&&seed%3!==0){const cell=canonicalVolumeCell(n),at=vscale(n,planetSurfaceRadius(world,n)-2);if(volumeGeology(world,at)==='ice'){const p={kind:'deposit',x:cell.x,y:cell.y,w:32,h:32,volumeGrid:true,volumeNatural:true,material:'ice',reserve:48,biome};const sample=volumeSurfaceSupportPoint(world,p);if(sample)entries.push({key:id(p),p,sample,chunk:volumeChunkKey(sample),revision:-1,solid:false});}}
 const copper=volumeCopperSurvey(world),nearCopper=copper&&vdot(n,copper.radial)>Math.cos(230/world.radius);
 if(nearCopper){
  // Surveyed exposures are markers anchored in real near-surface ore, never
  // independent deposits. A bounded two candidates per coarse chart cell.
  const offset=seed%9;let placed=0;
  for(let i=0;i<9&&placed<2;i++){const j=(offset+i*5)%9,cell=canonicalVolumeCell(chartRadial(a.face,(a.i*3+(j%3)+.5)*VOLUME_GRID_CELL,(a.j*3+Math.floor(j/3)+.5)*VOLUME_GRID_CELL,VOLUME_GRID_SIZE)),radial=volumeGridToRadial(cell.x+16,cell.y+16),at=radial?vscale(radial,planetSurfaceRadius(world,radial)-3):null;
   if(!at||volumeGeology(world,at)!=='cuprite'||entries.some(e=>e.p.x===cell.x&&e.p.y===cell.y))continue;
   const p={kind:'deposit',x:cell.x,y:cell.y,w:32,h:32,volumeGrid:true,volumeNatural:true,material:'cuprite',reserve:48,biome},sample=volumeSurfaceSupportPoint(world,p);if(!sample)continue;
   entries.push({key:id(p),p,sample,chunk:volumeChunkKey(sample),revision:-1,solid:false,exposed:true});placed++;
  }
 }
 if(seed%8===0){const cell=canonicalVolumeCell(n),center=physicalVolumeGridGround(world,cell.x+16,cell.y+16);if(center){const material=volumeGeology(world,vscale(vnorm(center),vlength(center)-18));if(material!=='ore'&&material!=='stone'&&material!=='ice'&&!entries.some(e=>e.key==='deposit:'+cell.x+','+cell.y)){const p={kind:'deposit',x:cell.x,y:cell.y,w:32,h:32,volumeGrid:true,volumeNatural:true,material,reserve:48,biome};entries.push({key:id(p),p});}}}
 return entries;
}
export function volumeSurfaceProps(world,position,overrides=new Map(),radius=VOLUME_PROP_RADIUS){
 const radial=vnorm(position),cells=localPlanetCells(radial,{cell:VOLUME_PROP_CELL,span:radius*1.65,size:VOLUME_GRID_SIZE}),found=new Map();
 for(const a of cells){const cell=surfaceCell(world,a);if(vlength(vsub(cell.point,position))>radius+60)continue;
  for(const entry of surfaceEntries(world,a,cell)){const {p,key}=entry;
   if(p.kind==='deposit'){if(p.material==='ice'||entry.exposed){const revision=world.revisions.get(entry.chunk)??0;if(entry.revision!==revision){const g=physicalVolumeGridGround(world,p.x+16,p.y+16,{accurate:true}),sample=g?vscale(vnorm(g),vlength(g)-3):null;entry.solid=Boolean(sample&&sampleVolumeDensity(world,sample)>0&&volumeGeology(world,sample)===p.material);entry.revision=revision;}if(!entry.solid)continue;}found.set(key,{...p});continue;}
   if(found.has(key))continue;const hp=overrides.get(key);if(hp===0)continue;
   const revision=world.revisions.get(entry.chunk)??0;
   if(entry.revision!==revision){entry.solid=sampleVolumeDensity(world,entry.sample)>=0;entry.revision=revision;}
   if(entry.solid)found.set(key,{...p,hp:hp??p.hp});
  }
 }
 return [...found.values()];
}
export function startVolumeUnits(unit){
 const {x,y}=VOLUME_GRID_SPAWN;
 return [Object.assign(unit('relay',x-192,y-32),{volumeGrid:true}),Object.assign(unit('crate',x+64,y+64),{volumeGrid:true})];
}
export function createVolumeStarterDeposits(world){
 // Visible starter pad is sampled from the actual physical rock. Drill
 // extraction will remove that rock, rather than invent a hidden reserve.
 const {x,y}=VOLUME_GRID_SPAWN,out=[];
 for(let j=0;j<4;j++)for(let i=0;i<4;i++){const px=x+128+i*32,py=y+64+j*32,p=physicalVolumeGridGround(world,px+16,py+16),material=volumeGeology(world,vscale(vnorm(p),vlength(p)-18));
  out.push({kind:'deposit',x:px,y:py,w:32,h:32,volumeGrid:true,volumeNatural:false,reserve:48,material});
 }
 return out;
}
