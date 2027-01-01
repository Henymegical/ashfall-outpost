import test from 'node:test';
import assert from 'node:assert/strict';
import {createMatch,addPlayer} from './match.js';
import {slots} from './factory.js';
import {serializeVolumeMatch} from './volume-match.js';
test('planetary stock is private and the actual inventory persists without retired equipment',()=>{
 const m=createMatch(0,7),a=addPlayer(m,'local'),b=addPlayer(m,'peer');assert.deepEqual(Object.keys(a.stock).sort(),[...slots].sort());
 const n=b.stock.drill;a.stock.drill--;assert.equal(b.stock.drill,n);
 const raw=serializeVolumeMatch(m);raw.players.local.stock.synth=300;const restored=createMatch(0,7,{raw}),q=addPlayer(restored,'local');assert.equal(q.stock.drill,a.stock.drill);assert.equal(q.stock.synth,undefined);
});
