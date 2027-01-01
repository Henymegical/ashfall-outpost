import test from 'node:test';
import assert from 'node:assert/strict';
import {CAVE_MINERAL_ART,identifyCaveMineral,mineralSourceColor,caveMineralGLSL} from './volume-mineral-art.js';
import {createPlanetVolume} from '../shared/simulation/planet-volume.js';
import {meshVolumeChunk} from '../shared/simulation/planet-volume-mesh.js';

test('cave material visuals identify actual material colors, not arbitrary rock or processed goods',()=>{
 const keys=Object.keys(CAVE_MINERAL_ART);assert.equal(new Set(keys.map(k=>CAVE_MINERAL_ART[k].pattern)).size,6);
 for(const k of keys){assert.equal(identifyCaveMineral(mineralSourceColor(k)),k);assert.ok(CAVE_MINERAL_ART[k].weight<.4);}
 for(const key of ['stone','ore','iron','metal','wire'])assert.equal(identifyCaveMineral(mineralSourceColor(key)),null);
 const glsl=caveMineralGLSL();assert.ok(glsl.includes('else return base;'));assert.ok(glsl.includes('if(exposure<.015)return base;'));assert.equal(glsl,caveMineralGLSL());
});
test('true terrain triangle colors identify their geological source at starter-cave walls',()=>{
 const w=createPlanetVolume(7),m=w.mouth,ids=[...new Set(m.branches.flatMap(b=>b.path).map(v=>v.map(n=>Math.floor(n/256)).join(':')))];
 const found=new Set();
 for(const id of ids){const mesh=meshVolumeChunk(w,id);for(let i=0;i<mesh.materials.length;i++){const material=mesh.materials[i],rgb=Array.from(mesh.colors.subarray(i*9,i*9+3),v=>v/255);assert.equal(identifyCaveMineral(rgb),CAVE_MINERAL_ART[material]?material:null);if(CAVE_MINERAL_ART[material])found.add(material);}}
 assert.ok(found.has('resonite')&&found.has('hematite')&&found.has('cuprite')&&found.has('cassiterite')&&found.has('sulfur'));
});
