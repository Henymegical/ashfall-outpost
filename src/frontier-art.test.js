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
import {remoteChunkProps} from '../shared/simulation/remote-world.js';
test('large remote billboards are selected from existing deterministic collision props, not a second visual-only spawn table',()=>{
 const t=createTerrain(10000),styles=new Map();let total=0;
 for(let y=23;y<30;y++)for(let x=39;x<46;x++){
  const props=remoteChunkProps(t,x,y);
  for(const p of props){const variant=Math.abs(Math.round(p.x*193+p.y*513)+Math.floor(p.x/32)*7+Math.floor(p.y/32)*13)%17,style=frontierArtStyle(t,p,variant);
   if(style.startsWith('landmark-')){assert.ok(p.remote&&p.w>=56&&p.hp>0);styles.set(style,(styles.get(style)??0)+1);total++;}
  }
 }
 assert.ok(total>50,JSON.stringify([...styles]));assert.ok(styles.has('landmark-basalt')&&styles.has('landmark-quartz')&&styles.has('landmark-canopy'));
});
