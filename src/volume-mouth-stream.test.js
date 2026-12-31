import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createPlanetVolume} from '../shared/simulation/planet-volume.js';
import {volumeMouthPatchIds,readyMouthCut,VOLUME_MOUTH_CUT} from './planet-volume-renderer.js';
test('the far surface opens a real mouth patch only after actual chunks are ready, never a fake void',()=>{
 const center=createPlanetVolume(7).mouth.tunnel[1],ids=volumeMouthPatchIds(center);
 assert.ok(ids.length>1&&ids.length<=27);assert.equal(readyMouthCut(center,()=>false),0);
 const ready=new Set(ids);assert.equal(readyMouthCut(center,id=>ready.has(id)),VOLUME_MOUTH_CUT);
 ready.delete(ids[0]);assert.equal(readyMouthCut(center,id=>ready.has(id)),0);
});
