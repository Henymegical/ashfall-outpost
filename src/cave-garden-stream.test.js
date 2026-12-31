import test from 'node:test';
import assert from 'node:assert/strict';
import {surveyCave} from '../shared/simulation/cave-layout.js';
import {caveGardenCandidates} from './cave-garden-stream.js';
test('garden streaming candidates are deterministic and never populate solid rock',()=>{
 for(const seed of [7,10000])for(const sector of [1,4,12,24]){
  const layout=surveyCave(sector,seed),a=caveGardenCandidates(layout),b=caveGardenCandidates(surveyCave(sector,seed));
  assert.deepEqual(a,b);assert.equal(new Set(a.map(p=>p.id)).size,a.length);
  for(const c of a)assert.equal(layout.grid[Math.floor(c.y/64)][Math.floor(c.x/64)],'.');
 }
});
