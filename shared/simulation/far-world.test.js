import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createTerrain,withTerrain,terrainHeight,isLevelFootprint,projectSurface,unprojectSurface} from './terrain.js';
import {FRONTIER_WIDTH,FRONTIER_HEIGHT,EXTENDED_WIDTH,EXTENDED_HEIGHT,isFarFrontier} from './geography.js';
import {farCacheCount} from './far-relief.js';
import {createProps,canStand,propId} from './world.js';
import {fieldFinds} from './frontier-find.js';
import {withYaw} from './projection.js';
import {parseCommand} from '../protocol/index.js';
test('the large continent preserves every existing terrain vertex, natural prop and landmark while appending deterministic distant geography',()=>{
 for(const seed of [0,54,8237,10000]){
  const old=createTerrain(seed,{extended:false}),far=createTerrain(seed,{remote:false}),clone=createTerrain(seed,{remote:false});
  assert.equal(far.width,EXTENDED_WIDTH);assert.equal(far.height,EXTENDED_HEIGHT);assert.deepEqual(far.heights,old.heights);
  const oldProps=withTerrain(old,createProps),props=withTerrain(far,createProps),again=withTerrain(clone,createProps);
  assert.deepEqual(props.filter(p=>!isFarFrontier(p.x,p.y)),oldProps);assert.deepEqual(props,again);
  assert.ok(props.length>oldProps.length*2);assert.equal(new Set(props.map(propId)).size,props.length);
  const oldFind=withTerrain(old,()=>fieldFinds(old,oldProps)),find=withTerrain(far,()=>fieldFinds(far,props));
  assert.deepEqual(find.slice(0,oldFind.length),oldFind);assert.equal(find.length,far.frontier.sites.length);assert.ok(find.length>=24);
  withTerrain(far,()=>{for(const d of far.farDeposits)assert.ok(isLevelFootprint(d.x,d.y,d.w,d.h),JSON.stringify(d));});
 }
});
test('lazy far relief is deterministic, continuous over chunk seams, slope bounded and picking invertible at all four azimuths',()=>{
 for(let seed=0;seed<16;seed++){
  const t=createTerrain(seed,{remote:false});withTerrain(t,()=>{
   const height=(x,y)=>terrainHeight(x,y);
   for(let x=FRONTIER_WIDTH-96;x<FRONTIER_WIDTH+1700;x+=32)for(let y=0;y<EXTENDED_HEIGHT;y+=256){
    const z=height(x,y);assert.ok(Math.abs(height(x+32,y)-z)<=13.0001,`seam x ${seed} ${x} ${y}: ${height(x+32,y)-z}`);
    assert.ok(Math.abs(height(x,y+32)-z)<=13.0001,`seam y ${seed} ${x} ${y}`);
   }
   for(let y=FRONTIER_HEIGHT-96;y<FRONTIER_HEIGHT+1700;y+=32)for(let x=0;x<EXTENDED_WIDTH;x+=256){
    const z=height(x,y);assert.ok(Math.abs(height(x+32,y)-z)<=13.0001);assert.ok(Math.abs(height(x,y+32)-z)<=13.0001);
   }
   for(const d of t.farDeposits){assert.ok(isLevelFootprint(d.x,d.y,d.w,d.h));for(let x=d.x-256;x<=d.x+d.w+256;x+=32)for(let y=d.y-256;y<=d.y+d.h+256;y+=32){
    const z=height(x,y);assert.ok(Math.abs(height(x+32,y)-z)<=13.0001);assert.ok(Math.abs(height(x,y+32)-z)<=13.0001);
   }}
   for(const yaw of [-30,60,150,240])withYaw(yaw,()=>{for(const p of [...t.frontier.sites.filter(s=>s.far),{x:16000,y:12000},{x:5100,y:8000}]){
    const q=projectSurface(p.x,p.y),r=unprojectSurface(q.x,q.y);assert.ok(Math.hypot(p.x-r.x,p.y-r.y)<.001,`${seed} ${yaw} ${p.x},${p.y}`);
   }});
   assert.ok(farCacheCount(t)<=96);
  });
 }
 assert.ok(parseCommand({type:'build',id:1,kind:'lamp',x:14080,y:15872,dir:0,portLane:0}));assert.ok(parseCommand({type:'build',id:1,kind:'lamp',x:17000,y:0,dir:0,portLane:0}));assert.equal(parseCommand({type:'build',id:1,kind:'lamp',x:65536,y:0,dir:0,portLane:0}),null);
});
