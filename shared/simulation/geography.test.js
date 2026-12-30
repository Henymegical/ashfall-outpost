import {createHash} from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createTerrain,withTerrain,projectSurface,unprojectSurface,isLevelFootprint} from './terrain.js';
import {createProps,canStand,SPAWN} from './world.js';
import {withYaw} from './projection.js';
import {fieldFinds} from './frontier-find.js';

test('64 worlds have accessible resources, level camps and invertible slopes',()=>{
  const mouths=new Set();
  for(let seed=0;seed<64;seed++){
    const world=createTerrain(seed,{extended:false});
    mouths.add(JSON.stringify(world.entry));
    withTerrain(world,()=>{
      const props=[...createProps(),world.mouth,{kind:'relay',x:1088,y:832,w:128,h:128},{kind:'crate',x:1024,y:1088,w:64,h:32}];
      for(const d of world.deposits)assert.ok(isLevelFootprint(d.x,d.y,d.w,d.h));
      assert.ok(isLevelFootprint(960,800,400,384));
      assert.ok(canStand(SPAWN.x,SPAWN.y,props));
      assert.ok(canStand(world.entry.x,world.entry.y,props));
      const width=world.width/8,height=world.height/8,grid=new Uint8Array(width*height);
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
          if(b%width<2||b%width>width-3||b<2*width||b>=(height-2)*width||grid[b])continue;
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

// Hashes were recorded on 8909538 before appending the frontier. They cover
// every original vertex and all old resource coordinates, types and IDs.
test('expanded worlds preserve the old basin byte for byte',()=>{
 const expected={8237:'004d73dd15e4cc4a1639e670b0c921822ea3304830e7198e360ea19ffd1f3e6b',54:'5823ee5209b1f1fa89acfdb844b8a9edd403ee4843754a90d3407a718298f0b6',123:'abe4bf3ba93848729a1df6fd5168c9eadc9c76ff35b6687331aae9b7250c8f16'};
 for(const [seed,hash] of Object.entries(expected)){
  const terrain=createTerrain(Number(seed),{classicRelief:true});
  assert.ok(terrain.width*terrain.height>2240*1920*2.5);
  withTerrain(terrain,()=>{
   const props=createProps(),old=props.filter(p=>p.x<2240&&p.y<1920);
   assert.equal(createHash('sha256').update(JSON.stringify([terrain.heights.slice(0,61).map(row=>row.slice(0,71)),old])).digest('hex'),hash);
   assert.ok(props.length>old.length+50);
   assert.equal(terrain.frontier.sites.length,12);
   for(const yaw of [-30,60,150,240])withYaw(yaw,()=>{
    for(let x=2080;x<terrain.width;x+=61)for(let y=1760;y<terrain.height;y+=67){
     const p=projectSurface(x,y),q=unprojectSurface(p.x,p.y);
     assert.ok(Math.hypot(x-q.x,y-q.y)<.001,`frontier projection ${seed} ${yaw} ${x},${y}`);
    }
   });
  });
 }
});

// These baseline hashes include every original 3520 × 3200 height, prop and find
// from df56ca3, not just the pre-expansion camp. The new ring cannot reroll saves.
test('outer ring preserves previous frontier and find positions while mineral labels evolve',()=>{
 const hashes={54:'6372849fd274769c641786babf1d633328dd48325b46031574bb3bddcef1aabb',8237:'c24f827035d420b9a6abd725212a7e0791af2a3676199c5d5b9cdc0c19d550ed',123:'4d8e501f56ba761f15511019c8b1b28becb623530d390fbfcfe55f192fe24f03'};
 for(const [seed,expected] of Object.entries(hashes)){const t=createTerrain(Number(seed),{classicRelief:true});withTerrain(t,()=>{const p=createProps(),old=p.filter(v=>v.x<3520&&v.y<3200),finds=fieldFinds(t,p);assert.equal(finds.length,12);assert.ok(finds.filter(f=>f.kind==='shard').every(f=>f.name==='Кварцевый нарост'&&f.resource==='crystal'));assert.equal(createHash('sha256').update(JSON.stringify([t.heights.slice(0,101).map(row=>row.slice(0,111)),old,finds.slice(0,6).map(f=>f.kind==='shard'?{...f,name:'Резонансный нарост'}:f)])).digest('hex'),expected);assert.ok(t.width*t.height>2240*1920*5);});}
});

test('new continuous terrain sculpts hills and hollows within regions without changing IDs or protected level pads',()=>{
 for(const seed of [54,8237,10000]){
  const old=createTerrain(seed,{classicRelief:true}),terrain=createTerrain(seed,{extended:false});
  const oldProps=withTerrain(old,createProps),newProps=withTerrain(terrain,createProps);assert.deepEqual(newProps,oldProps);
  const differences=[];
  for(let j=0;j<terrain.heights.length;j++)for(let i=0;i<terrain.heights[j].length;i++){
   const h=terrain.heights[j][i];assert.ok(Number.isFinite(h)&&h>=-72.001&&h<=96.001);
   if(i)assert.ok(Math.abs(h-terrain.heights[j][i-1])<=13.001);
   if(j)assert.ok(Math.abs(h-terrain.heights[j-1][i])<=13.001);
   if(i*32>=1600&&j*32>=1400&&Math.abs(old.heights[j][i])<5)differences.push(h-old.heights[j][i]);
  }
  assert.ok(Math.max(...differences)>15&&Math.min(...differences)<-15,'new relief in former flats');
  withTerrain(terrain,()=>{
   assert.ok(isLevelFootprint(960,800,400,384));for(const d of terrain.deposits)assert.ok(isLevelFootprint(d.x,d.y,d.w,d.h));
   let flats=0,total=0;for(let x=2304;x<=terrain.width-128;x+=64)for(let y=128;y<=terrain.height-128;y+=64){total++;if(isLevelFootprint(x,y,64,64))flats++;}
   assert.ok(flats>total*.08,'natural building pads '+flats+'/'+total);
   for(const yaw of [-30,60,150,240])withYaw(yaw,()=>{for(const [x,y] of [[2300,1600],[2750,2200],[4550,3875],[1180,1010]]){const p=projectSurface(x,y),q=unprojectSurface(p.x,p.y);assert.ok(Math.hypot(q.x-x,q.y-y)<.001);}});
  });
 }
});
