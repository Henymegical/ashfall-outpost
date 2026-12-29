import test from 'node:test';
import assert from 'node:assert/strict';
import {createTerrain,withTerrain,projectSurface,unprojectSurface,isLevelFootprint} from './terrain.js';
import {createProps,canStand,SPAWN} from './world.js';
import {withYaw} from './projection.js';

test('64 worlds have accessible resources, level camps and invertible slopes',()=>{
  const mouths=new Set();
  for(let seed=0;seed<64;seed++){
    const world=createTerrain(seed);
    mouths.add(JSON.stringify(world.entry));
    withTerrain(world,()=>{
      const props=[...createProps(),world.mouth,{kind:'relay',x:1088,y:832,w:128,h:128},{kind:'crate',x:1024,y:1088,w:64,h:32}];
      for(const d of world.deposits)assert.ok(isLevelFootprint(d.x,d.y,d.w,d.h));
      assert.ok(isLevelFootprint(960,800,400,384));
      assert.ok(canStand(SPAWN.x,SPAWN.y,props));
      assert.ok(canStand(world.entry.x,world.entry.y,props));
      const width=280,height=240,grid=new Uint8Array(width*height);
      for(const p of props){
        if(p.kind==='deposit')continue;
        for(let j=Math.floor((p.y-11)/8);j<=(p.y+p.h+11)/8;j++)
          for(let i=Math.floor((p.x-11)/8);i<=(p.x+p.w+11)/8;i++)
            if(!canStand(i*8,j*8,[p],11))grid[j*width+i]=1;
      }
      const queue=[126*width+140];
      grid[queue[0]]=2;
      for(let k=0;k<queue.length;k++){
        const a=queue[k];
        for(const b of [a-1,a+1,a-width,a+width]){
          if(b%width<2||b%width>277||b<2*width||b>=238*width||grid[b])continue;
          grid[b]=2;queue.push(b);
        }
      }
      assert.equal(grid[world.entry.y/8*width+world.entry.x/8],2);
      for(const p of props){
        const i=Math.round((p.x+p.w/2)/8),j=Math.round((p.y+p.h/2)/8);
        assert.ok(grid[j*width+i]===2||grid[j*width+Math.floor(p.x/8)-2]===2||grid[j*width+Math.ceil((p.x+p.w)/8)+2]===2||grid[(Math.floor(p.y/8)-2)*width+i]===2||
          grid[(Math.ceil((p.y+p.h)/8)+2)*width+i]===2,'unreachable '+seed+' '+JSON.stringify(p));
      }
      for(const yaw of [-30,60,150,240])withYaw(yaw,()=>{
        for(let x=16;x<2240;x+=64){
          const y=(x*13+seed*32)%1920,p=projectSurface(x,y),q=unprojectSurface(p.x,p.y);
          assert.ok(Math.hypot(x-q.x,y-q.y)<.001);
        }
      });
    });
  }
  assert.ok(mouths.size>40);
  assert.deepEqual(createTerrain(983),createTerrain(983));
  assert.deepEqual(withTerrain(createTerrain(682),createProps),withTerrain(createTerrain(682),createProps));
});
