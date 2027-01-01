import {VOLUME_DRILL_MATERIALS,MATERIALS} from './materials.js';
import {volumeDepth} from './planet-volume.js';
import {surfaceBiomeAt,caveBiomeAt,VOLUME_SURFACE_BIOMES,VOLUME_CAVE_BIOMES} from './volume-biome.js';
const biomes={...VOLUME_SURFACE_BIOMES,...VOLUME_CAVE_BIOMES};
const bounded=(n,max)=>Math.max(0,Math.min(max,Number.isFinite(n)?Math.floor(n):0));
const validBiome=k=>typeof k==='string'&&Object.hasOwn(biomes,k);
const depthLimit=3072;
// Only explicitly known natural material slots and bounded fields; no unbounded coordinate
// history or client-provided research tags in the shared room snapshot.
export function createVolumeCatalogue(raw={}){
 const out={};
 for(const k of VOLUME_DRILL_MATERIALS){
  const r=raw?.[k];if(!r||!validBiome(r.firstBiome)||!validBiome(r.deepBiome))continue;
  const manual=bounded(r.manual,9999),drilled=bounded(r.drilled,9999);if(!manual&&!drilled)continue;
  const minDepth=bounded(r.minDepth,depthLimit),maxDepth=Math.max(minDepth,bounded(r.maxDepth,depthLimit));
  out[k]={manual,drilled,minDepth,maxDepth,firstBiome:r.firstBiome,deepBiome:r.deepBiome};
 }
 return out;
}
// Only invoked with the natural cell awards returned by physical excavation.
// Recuts, filled soil, inventory transfers and guessed material identifiers
// never create a geological finding. The material and biome are sampled at
// the actual removed voxel centre, not at the expedition actor.
export function recordVolumeCatalogue(programme,world,samples,source){
 if(!programme||!world||!['manual','drilled'].includes(source)||!Array.isArray(samples))return;
 programme.catalogue??={};
 for(const sample of samples){
  if(!VOLUME_DRILL_MATERIALS.includes(sample?.material)||!Array.isArray(sample.point)||sample.point.length!==3||!sample.point.every(Number.isFinite))continue;
  const depth=bounded(volumeDepth(world,sample.point),depthLimit),biome=depth<45?surfaceBiomeAt(world,sample.point):caveBiomeAt(world,sample.point);
  const old=programme.catalogue[sample.material],r=old??{manual:0,drilled:0,minDepth:depth,maxDepth:depth,firstBiome:biome,deepBiome:biome};
  r[source]=bounded(r[source]+1,9999);r.minDepth=Math.min(r.minDepth,depth);
  if(depth>r.maxDepth){r.maxDepth=depth;r.deepBiome=biome;}
  programme.catalogue[sample.material]=r;
 }
}
export function volumeCatalogueRows(raw){
 return Object.entries(createVolumeCatalogue(raw)).map(([key,r])=>({key,name:MATERIALS[key].name,color:MATERIALS[key].color,manual:r.manual,drilled:r.drilled,minDepth:r.minDepth,maxDepth:r.maxDepth,firstBiome:biomes[r.firstBiome].name,deepBiome:biomes[r.deepBiome].name}));
}
