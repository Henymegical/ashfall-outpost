import test from 'node:test';
import assert from 'node:assert/strict';
import {exteriorMistBanks,mistCenter} from './volume-atmosphere.js';
import {createPlanetVolume,VOLUME_RADIUS,vlength,vsub} from '../shared/simulation/planet-volume.js';
test('planet fog banks have stable seeded world anchors, physical height and independent drifting layers',()=>{
 const w=createPlanetVolume(7),p=[0,0,VOLUME_RADIUS],a=exteriorMistBanks(w,p),b=exteriorMistBanks(w,[18,0,VOLUME_RADIUS]);assert.ok(a.length>4&&a.length<=20);
 for(const x of a){const y=b.find(q=>q.id===x.id);if(y)assert.deepEqual(x.point,y.point);assert.ok(vlength(mistCenter(x,1000,0))>vlength(x.point)+20);assert.ok(vlength(vsub(mistCenter(x,1000,1),mistCenter(x,1000,0)))>14);assert.ok(vlength(vsub(mistCenter(x,10000),mistCenter(x,1000)))>2);}
 assert.deepEqual(exteriorMistBanks(w,p),a);
});
