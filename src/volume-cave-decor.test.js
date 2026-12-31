import {test} from 'node:test';
import assert from 'node:assert/strict';
import {volumeCaveDecorCandidates} from './volume-cave-decor.js';
import {createPlanetVolume,volumeDepth} from '../shared/simulation/planet-volume.js';
test('the actual starter mouth has prepared slope decor before the player descends',()=>{
 const world=createPlanetVolume(7),p=world.mouth.approach;
 assert.ok(volumeDepth(world,p)<20);
 const decor=volumeCaveDecorCandidates(world,p);
 assert.ok(decor.some(v=>v.id.startsWith(world.mouth.id+':arch:')&&v.type==='fungi'));
 assert.ok(decor.every(v=>volumeDepth(world,v.point)>=25));
});
