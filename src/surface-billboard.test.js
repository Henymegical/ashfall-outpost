import test from 'node:test';
import assert from 'node:assert/strict';
import {isSurfaceBillboard,isSurfaceDecal} from './surface-billboard.js';
test('only surface nature uses fixed camera-facing sprites',()=>{
  for(const kind of ['tree','rock','crystal'])assert.equal(isSurfaceBillboard(kind),true);
  for(const kind of ['deposit','relay','furnace','drill','belt','turret','crate','ruin','cave'])assert.equal(isSurfaceBillboard(kind),false);
});

test('ore alone is a world-plane decal',()=>{
  assert.equal(isSurfaceDecal('deposit'),true);
  assert.equal(isSurfaceDecal('tree'),false);
});
