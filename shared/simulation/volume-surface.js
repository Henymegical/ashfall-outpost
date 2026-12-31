import {VOLUME_SURFACE_BIOMES,surfaceBiomeAt} from './volume-biome.js';
import {localPlanetCells,chartRadial,stablePlanetHash} from './planet-sphere.js';
import {VOLUME_GRID_SIZE,VOLUME_GRID_CELL,VOLUME_GRID_SPAWN,canonicalVolumeCell,volumeUnitCenter,physicalVolumeGridGround,gridFaceAt,volumeGridToRadial} from './volume-grid.js';
import {planetSurfaceRadius,volumeGeology,volumeClimate,volumeDepth,vscale,vsub,vlength,vnorm,volumeChunkKey,sampleVolumeDensity} from './planet-volume.js';

export const VOLUME_PROP_RADIUS=1050,VOLUME_PROP_CELL=96;
const kinds={tree:{hp:2,w:32,h:32},rock:{hp:3,w:32,h:32},crystal:{hp:3,w:32,h:32}};
const id=p=>p.kind+':'+p.x+','+p.y;
const h=(seed,face,i,j)=>stablePlanetHash({face,i,j},seed);
export function volumeSurfaceBiome(radial,seed){
 return surfaceBiomeAt({seed,radius:3072},radial);
}
export function volumeSurfaceProps(world,position,overrides=new Map(),radius=VOLUME_PROP_RADIUS){
 const radial=vnorm(position),cells=localPlanetCells(radial,{cell:VOLUME_PROP_CELL,span:radius*1.65,size:VOLUME_GRID_SIZE}),found=new Map();
 for(const a of cells){
  const n=chartRadial(a.face,(a.i+.5)*VOLUME_PROP_CELL,(a.j+.5)*VOLUME_PROP_CELL,VOLUME_GRID_SIZE),point=vscale(n,planetSurfaceRadius(world,n));
  if(vlength(vsub(point,position))>radius+60||world.entrances.some(m=>vlength(vsub(point,m.surface))<115)||vlength(vsub(point,[0,0,world.radius]))<250)continue;
  const seed=h(world.seed,a.face,a.i,a.j),biome=surfaceBiomeAt(world,n);
  const starter=vlength(vsub(point,[0,0,world.radius]))<500, density=VOLUME_SURFACE_BIOMES[biome].density;
  const baseCount=seed%10<4?0:seed%10<9?1:2;
  const extra=(seed>>>8)%100/100,count=starter?baseCount:density<1&&extra>density?0:baseCount+(density>1&&extra<density-1&&baseCount<2?1:0);
  for(let k=0;k<count;k++){
   const rand=h(world.seed^Math.imul(k+1,0x2a88f),a.face,a.i,a.j);
   const innerX=(a.i*3+(rand%3)+.5)*VOLUME_GRID_CELL,innerY=(a.j*3+((rand>>>5)%3)+.5)*VOLUME_GRID_CELL;
   const cell=canonicalVolumeCell(chartRadial(a.face,innerX,innerY,VOLUME_GRID_SIZE));
   const kind=biome==='garden'?(rand%5<4?'tree':'rock'):biome==='crystal'?(rand%4<3?'crystal':'rock'):biome==='salts'?(rand%5<2?'crystal':rand%2?'tree':'rock'):(rand%5<3?'rock':rand%2?'tree':'crystal');
   const p={kind,x:cell.x,y:cell.y,...kinds[kind],volumeGrid:true,volumeNatural:true,biome};
   const key=id(p);if(found.has(key))continue;
   const value=overrides.get(key);if(value===0)continue;p.hp=value??p.hp;
   const ground=volumeUnitCenter(world,p);
   if(!ground||sampleVolumeDensity(world,vscale(vnorm(ground),vlength(ground)-16))<0)continue;
   found.set(key,p);
  }
  if(seed%8===0){
   const cell=canonicalVolumeCell(n),center=physicalVolumeGridGround(world,cell.x+16,cell.y+16);
   if(center){const material=volumeGeology(world,vscale(vnorm(center),vlength(center)-18));if(material!=='ore'&&material!=='stone'){
    const p={kind:'deposit',x:cell.x,y:cell.y,w:32,h:32,volumeGrid:true,volumeNatural:true,material,reserve:48,biome};found.set(id(p),p);
   }}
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
  out.push({kind:'deposit',x:px,y:py,w:32,h:32,volumeGrid:true,volumeNatural:false,reserve:48,material:material==='stone'?'ore':material});
 }
 return out;
}
