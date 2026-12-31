import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createPlanetVolume,excavateVolume,planetSurfaceRadius,volumeGeology,volumeDepth,VOLUME_VOXEL} from './planet-volume.js';
import {createVolumeProgramme} from './volume-programme.js';
import {recordVolumeCatalogue,createVolumeCatalogue,volumeCatalogueRows} from './volume-catalogue.js';
import {surfaceBiomeAt,caveBiomeAt} from './volume-biome.js';
import {createMatch,addPlayer,stepMatch} from './match.js';
import {serializeVolumeMatch} from './volume-match.js';
import {unit,supply} from './factory.js';
import {advanceVolumeDrill} from './volume-industry.js';

test('physical cell awards register real material, depth and biome, never a repeated cut or filled soil',()=>{
 const w=createPlanetVolume(7),r=planetSurfaceRadius(w,[0,0,1]),p=[0,0,r-20],preview=createPlanetVolume(7),first=excavateVolume(preview,p,26);
 assert.ok(first.samples.length>1);const artificial=first.samples[0];
 w.filled.add(artificial.point.map(v=>Math.floor(v/VOLUME_VOXEL)).join(':'));
 const result=excavateVolume(w,p,26),prog=createVolumeProgramme();
 assert.ok(result.samples.length===first.samples.length-1);assert.ok(result.samples.every(s=>volumeGeology(w,s.point)===s.material));
 recordVolumeCatalogue(prog,w,result.samples,'manual');
 assert.equal(Object.values(prog.catalogue).reduce((n,r)=>n+r.manual,0),result.samples.length);
 for(const sample of result.samples){const depth=Math.max(0,Math.floor(volumeDepth(w,sample.point))),biome=depth<45?surfaceBiomeAt(w,sample.point):caveBiomeAt(w,sample.point),row=prog.catalogue[sample.material];assert.ok(row.minDepth<=depth&&row.maxDepth>=depth);assert.ok(row.firstBiome||biome);}
 const snapshot=JSON.stringify(prog.catalogue),repeat=excavateVolume(w,p,26);assert.deepEqual(repeat.samples,[]);recordVolumeCatalogue(prog,w,repeat.samples,'manual');assert.equal(JSON.stringify(prog.catalogue),snapshot);
 assert.deepEqual(createVolumeProgramme(prog).catalogue,prog.catalogue);
 assert.deepEqual(createVolumeCatalogue({bad:{manual:1,firstBiome:'garden',deepBiome:'garden'},ore:{manual:2,firstBiome:'<script>',deepBiome:'garden'}}),{});
 assert.equal(volumeCatalogueRows(prog.catalogue).length,Object.keys(prog.catalogue).length);
});
test('a genuinely powered spherical drill registers only actual extracted samples and saves them',()=>{
 const m=createMatch(0,7,{volume:true}),a=addPlayer(m,'local');
 const drill=Object.assign(unit('drill',3200,3136),{volumeGrid:true}),generator=Object.assign(unit('machine',3072,3008),{volumeGrid:true});m.units.push(generator,drill);m.unitsById.set('catalogue-drill',drill);m.unitsById.set('catalogue-generator',generator);
 assert.equal(m.powerOverride,false);assert.ok(supply(m.units));assert.ok(drill.powered);assert.equal(advanceVolumeDrill(drill,4000,m),true);
 assert.ok(Object.values(m.research.volume.catalogue).reduce((n,r)=>n+r.drilled,0)>0);
 assert.ok(Object.values(m.research.volume.catalogue).every(r=>r.manual===0));
 const saved=serializeVolumeMatch(m),restored=createMatch(0,7,{volume:true,raw:saved});addPlayer(restored,'local');
 assert.deepEqual(restored.research.volume.catalogue,m.research.volume.catalogue);
 const testMatch=createMatch(0,7,{volume:true});testMatch.powerOverride=true;
 const testDrill=Object.assign(unit('drill',3200,3136),{volumeGrid:true,powered:true});assert.equal(advanceVolumeDrill(testDrill,4000,testMatch),true);assert.deepEqual(testMatch.research.volume.catalogue,{});
});
