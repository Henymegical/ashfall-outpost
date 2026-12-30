import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createTerrain} from '../shared/simulation/terrain.js';
import {frontierTint,frontierArtStyle} from './frontier-art.js';
test('frontier palette leaves original land untouched and identifies distinct native habitat art',()=>{
 const t=createTerrain(8237);assert.deepEqual(frontierTint(t,1120,1010),[0,0,0]);
 const grove=t.frontier.sites.find(s=>s.kind==='grove'),shard=t.frontier.sites.find(s=>s.kind==='shard');
 assert.ok(frontierTint(t,grove.x,grove.y)[1]>0);assert.ok(frontierTint(t,shard.x,shard.y)[2]>0);
 const prop={x:grove.x-20,y:grove.y-20,w:40,h:40,kind:'tree'};
 assert.equal(frontierArtStyle(t,prop,1),'sail');assert.equal(frontierArtStyle(t,prop,2),'lantern');
 assert.equal(frontierArtStyle(t,{...prop,x:1120,y:1010},1),'standard');
});
