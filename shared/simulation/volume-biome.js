import {volumeClimate,volumeDepth,volumeGeology,volumeTemperature,planetSurfaceRadius} from './planet-volume.js';
import {PLANET_FACES,chartRadial,canonicalChart} from './planet-sphere.js';

const palette=(r,g,b)=>[r,g,b];
// Each biome owns its ecological role rather than just re-tinting the same
// random distribution. Existing resources remain real physical geology.
export const VOLUME_SURFACE_BIOMES=Object.freeze({
 garden:{name:'Споровые сады',soil:palette(.19,.255,.24),plants:['reed','sail','lantern','standard','sail'],crystals:['talus-crystal','standard'],rocks:['standard'],fauna:['grazer','bloom','roottrap','skitter','grazer'],density:1.28,habitat:1.15},
 crystal:{name:'Люменитовые поля',soil:palette(.245,.224,.30),plants:['lantern','sail','lantern'],crystals:['needle-crystal','glass','amethyst','talus-crystal'],rocks:['standard','basalt'],fauna:['mimic','shellback','glider','mimic','skitter'],density:1.08,habitat:1.0},
 basalt:{name:'Пепельные гряды',soil:palette(.285,.219,.213),plants:['standard','lantern','sail'],crystals:['talus-crystal','needle-crystal'],rocks:['basalt','basalt','standard'],fauna:['shellback','mimic','skitter','shellback'],density:.82,habitat:.85},
 salts:{name:'Солевые равнины',soil:palette(.28,.275,.257),plants:['reed','lantern','reed'],crystals:['glass','talus-crystal'],rocks:['saltstone','saltstone','standard'],fauna:['grazer','glider','skitter','glider'],density:.62,habitat:.68},
});
export const VOLUME_CAVE_BIOMES=Object.freeze({
 root:{name:'Корневой пласт',flora:'fungi',cap:0x9d6d86,highlight:0xbe94ad,light:[.12,.07,.13],fauna:['runner','spitter','skitter','runner','lamellid']},
 vein:{name:'Рудные трещины',flora:'fan',cap:0x699b91,highlight:0xa2c8a9,light:[.07,.15,.13],fauna:['skitter','spindle','burrower','runner','lamellid']},
 sulfur:{name:'Серные жилы',flora:'mat',cap:0xc19662,highlight:0xe9c58f,light:[.15,.095,.035],fauna:['spitter','bell','burrower','spitter']},
 deep:{name:'Глубинный кварц',flora:'prism',cap:0x8c86b8,highlight:0xc6bbec,light:[.07,.095,.20],fauna:['spindle','bell','burrower','skitter']},
});
const smooth=(a,b,t)=>{const u=Math.max(0,Math.min(1,(t-a)/(b-a)));return u*u*(3-2*u);};
export function surfaceBiomeWeights(climate){
 const garden=smooth(.57,.67,climate.moisture),crystal=(1-garden)*smooth(.57,.67,climate.mineral),basalt=(1-garden-crystal)*smooth(.50,.60,climate.thermal);
 return {garden,crystal,basalt,salts:Math.max(0,1-garden-crystal-basalt)};
}
export function surfaceBiomeAt(world,radial){
 const c=volumeClimate(world,radial);return c.moisture>.62?'garden':c.mineral>.62?'crystal':c.thermal>.55?'basalt':'salts';
}
export function caveBiomeAt(world,point){
 const d=volumeDepth(world,point),rock=volumeGeology(world,point),heat=volumeTemperature(world,point);
 if(d<145)return 'root';
 if(d>720||heat>30||rock==='crystal'&&d>390)return 'deep';
 if(rock==='sulfur'||heat>5&&d>420)return 'sulfur';
 if(d<340&&volumeClimate(world,point).moisture>.63)return 'root';
 return 'vein';
}
export const surfaceBiomeFauna=(world,radial,hash=0)=>{const fauna=VOLUME_SURFACE_BIOMES[surfaceBiomeAt(world,radial)].fauna;return fauna[(hash>>>0)%fauna.length];};
export const caveBiomeFauna=(world,point,hash=0)=>{const fauna=VOLUME_CAVE_BIOMES[caveBiomeAt(world,point)].fauna;return fauna[(hash>>>0)%fauna.length];};

// Six padded cube-face charts of the identical seed climate used by flora
// and fauna. Smooth shader interpolation follows the actual physical biome
// rather than an unrelated sinusoidal or player-relative tint.
export function createVolumeClimateAtlas(world,size=49){
 const width=size*PLANET_FACES.length,height=size,data=new Uint8Array(width*height*4);
 for(let face=0;face<PLANET_FACES.length;face++)for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const n=chartRadial(PLANET_FACES[face].id,x,y,size-1),c=volumeClimate(world,n),i=(y*width+face*size+x)*4;
  data[i]=Math.round(255*c.moisture);data[i+1]=Math.round(255*c.mineral);data[i+2]=Math.round(255*c.thermal);// Alpha stores original physical relief in one-meter units. It is not
  // opacity: the same texture is an opaque RGB climate/height data atlas.
  data[i+3]=Math.max(0,Math.min(255,Math.round(planetSurfaceRadius(world,n)-world.radius)+128));
 }
 return {width,height,size,data};
}
export function climateAtlasUV(radial,size=49){const {face,x,y}=canonicalChart(radial,size-1),i=PLANET_FACES.findIndex(f=>f.id===face);return [(i*size+x+.5)/(size*6),(y+.5)/size];}
