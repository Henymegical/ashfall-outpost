import test from 'node:test';
import assert from 'node:assert/strict';
import {isSurfaceBillboard} from './surface-billboard.js';
test('only surface nature uses fixed camera-facing sprites',()=>{
  for(const kind of ['tree','rock','crystal','deposit'])assert.equal(isSurfaceBillboard(kind),true);
  for(const kind of ['relay','furnace','drill','belt','turret','crate','ruin','cave'])assert.equal(isSurfaceBillboard(kind),false);
});
