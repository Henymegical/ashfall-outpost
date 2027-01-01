import test from 'node:test';
import assert from 'node:assert/strict';
import {fillVolumeMouthVisual} from './volume-mouth-visual.js';
import {createPlanetVolume,vlength,vsub} from '../shared/simulation/planet-volume.js';
test('entry art follows two real directional mouths at their own physical scales without camera-dependent orientation',()=>{
 const w=createPlanetVolume(7),p=w.entrances[0].approach,origins=new Float32Array(8),dirs=new Float32Array(8);
 const expected=w.entrances.filter(m=>m.entry&&vlength(vsub(m.surface,p))<2200).sort((a,b)=>vlength(vsub(a.surface,p))-vlength(vsub(b.surface,p))).slice(0,2);
 assert.equal(fillVolumeMouthVisual(w,p,origins,dirs),expected.length);
 for(let i=0;i<expected.length;i++){
  const m=expected[i];for(let j=0;j<3;j++){assert.ok(Math.abs(origins[i*4+j]-m.surface[j])<.001);assert.ok(Math.abs(dirs[i*4+j]-m.entry.forward[j])<1e-6);}
  assert.ok(Math.abs(origins[i*4+3]-m.entry.lengthScale)<1e-6);assert.ok(Math.abs(dirs[i*4+3]-m.entry.depthScale)<1e-6);
 }
 assert.equal(fillVolumeMouthVisual({entrances:[]},p,origins,dirs),0);assert.ok(origins.every(x=>x===0)&&dirs.every(x=>x===0));
});
