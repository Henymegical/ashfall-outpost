import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlanetVolume,volumeClimate,planetSurfaceRadius,vscale} from './planet-volume.js';
import {PLANET_FACES,chartRadial} from './planet-sphere.js';
import {VOLUME_SURFACE_BIOMES,VOLUME_CAVE_BIOMES,surfaceBiomeWeights,surfaceBiomeAt,caveBiomeAt,surfaceBiomeFauna,caveBiomeFauna,createVolumeClimateAtlas,climateAtlasUV} from './volume-biome.js';
import {surfaceProfile} from './surface-ecology.js';
import {CAVE_CREATURES} from './cave-creatures.js';
import {volumeSurfaceProps} from './volume-surface.js';

test('seeded climate has four biologically different surface biomes, coherent weights and actual fauna',()=>{
 const w=createPlanetVolume(7),samples=new Map();
 for(const f of PLANET_FACES)for(let y=0;y<=16;y++)for(let x=0;x<=16;x++){
  const n=chartRadial(f.id,x,y,16),k=surfaceBiomeAt(w,n),weights=surfaceBiomeWeights(volumeClimate(w,n));
  assert.ok(Math.abs(Object.values(weights).reduce((a,b)=>a+b,0)-1)<1e-8); if(!samples.has(k))samples.set(k,n);
  for(let i=0;i<5;i++)assert.ok(VOLUME_SURFACE_BIOMES[k].fauna.includes(surfaceBiomeFauna(w,n,i)));
 }
 assert.equal(samples.size,4);assert.equal(new Set(Object.values(VOLUME_SURFACE_BIOMES).map(p=>p.fauna.join(','))).size,4);
 const propKinds=new Map();for(const [k,n] of samples){const props=volumeSurfaceProps(w,vscale(n,planetSurfaceRadius(w,n)),new Map(),500);propKinds.set(k,props.length);assert.ok(props.every(p=>VOLUME_SURFACE_BIOMES[p.biome]));}
 assert.ok([...propKinds.values()].some(n=>n>0));assert.equal(surfaceProfile('grazer').passive,true);
});
test('climate texture samples physical climate and cube boundaries share identical texels',()=>{
 const w=createPlanetVolume(7),atlas=createVolumeClimateAtlas(w),N=atlas.size,read=(f,x,y)=>Array.from(atlas.data.slice((y*atlas.width+f*N+x)*4,(y*atlas.width+f*N+x)*4+3));
 const edge=new Map();for(let i=0;i<6;i++)for(let y=0;y<N;y++)for(let x=0;x<N;x++){
  const n=chartRadial(PLANET_FACES[i].id,x,y,N-1),c=volumeClimate(w,n),sample=read(i,x,y);assert.deepEqual(sample,[c.moisture,c.mineral,c.thermal].map(v=>Math.round(255*v)));
  if(x===0||x===N-1||y===0||y===N-1){const key=n.map(v=>v.toFixed(7).replace('-0.0000000','0.0000000')).join(',');if(edge.has(key))assert.deepEqual(edge.get(key),sample);else edge.set(key,sample);}
  const uv=climateAtlasUV(n,N);assert.ok(uv.every(v=>v>0&&v<1));
 }
 assert.ok(edge.size>500);
});
test('underground ecosystem changes with real depth and geology; all species have a simulation profile',()=>{
 const w=createPlanetVolume(7),seen=new Set();for(const f of PLANET_FACES)for(let y=0;y<=5;y++)for(let x=0;x<=5;x++)for(const d of [90,200,420,590,700,850,1050]){
  const n=chartRadial(f.id,x,y,5),point=vscale(n,planetSurfaceRadius(w,n)-d),k=caveBiomeAt(w,point);seen.add(k);for(let i=0;i<4;i++)assert.ok(CAVE_CREATURES[caveBiomeFauna(w,point,i)]);
 }
 assert.deepEqual([...seen].sort(),Object.keys(VOLUME_CAVE_BIOMES).sort());
});
test('biome cores differ in generated composition, not only color',()=>{
 const w=createPlanetVolume(7),samples={garden:[1098.294946179731,2510.388448410814,1412.0935022310828],salts:[691.5791296656203,2766.316518662481,-1037.3686944984304],crystal:[-976.1320866557257,2231.1590552130874,1812.8167323606335],basalt:[1413.782566525331,942.5217110168874,2513.3912293783665]},counts={};
 for(const [biome,point] of Object.entries(samples)){
  assert.equal(surfaceBiomeAt(w,point),biome);const props=volumeSurfaceProps(w,point,new Map(),550),types={tree:0,rock:0,crystal:0,deposit:0};for(const p of props)types[p.kind]++;counts[biome]=types;
 }
 assert.ok(counts.garden.tree>counts.salts.tree*4);assert.ok(counts.crystal.crystal>counts.crystal.tree*5);assert.ok(counts.basalt.rock>counts.basalt.tree*2);
});
test('climate data atlas carries original relief rather than treating low valleys as underground',()=>{const w=createPlanetVolume(151),atlas=createVolumeClimateAtlas(w),N=atlas.size;let reliefMin=Infinity,reliefMax=-Infinity;for(let f=0;f<6;f++)for(let y=0;y<N;y+=6)for(let x=0;x<N;x+=6){const n=chartRadial(PLANET_FACES[f].id,x,y,N-1),actual=planetSurfaceRadius(w,n)-w.radius,encoded=atlas.data[(y*atlas.width+f*N+x)*4+3]-128;assert.ok(Math.abs(encoded-actual)<=.51);reliefMin=Math.min(reliefMin,encoded);reliefMax=Math.max(reliefMax,encoded);}assert.ok(reliefMin< -20&&reliefMax>20);});
