import {test} from 'node:test';import assert from 'node:assert/strict';import {surfaceHeightWindow} from './surface-height-window.js';
import {groundViewRadius} from './surface-chunks.js';
import {makeHeightField} from './height-perspective.js';
import {createTerrain,withTerrain,projectSurface} from '../shared/simulation/terrain.js';
import {withYaw} from './projection.js';
test('large surface local height field covers viewport ray, retains window during normal walking, and follows distant explorers',()=>{
 const W=16384,H=16384,screen=[1920,1080],zoom=.75,r=groundViewRadius(...screen,zoom);
 const p={x:8000,y:8000},a=surfaceHeightWindow(p,W,H,...screen,zoom);
 assert.ok(a.width<W&&a.height<H);assert.ok(a.x<=p.x-r&&a.x+a.width>=p.x+r);
 assert.equal(surfaceHeightWindow({x:p.x+64,y:p.y+64},W,H,...screen,zoom,a),a);
 for(const q of [{x:2,y:4},{x:16003,y:100},{x:16200,y:16100}]){
  const b=surfaceHeightWindow(q,W,H,...screen,zoom,a);assert.ok(b.x>=0&&b.y>=0&&b.x+b.width<=W&&b.y+b.height<=H);
  assert.ok(b.x<=Math.max(0,q.x-r)&&b.x+b.width>=Math.min(W,q.x+r));
  assert.ok(b.y<=Math.max(0,q.y-r)&&b.y+b.height>=Math.min(H,q.y+r));
 }
});
test('local rotating raster agrees with full terrain in its interior, including shared global sample alignment',()=>{
 const terrain=createTerrain(54,{extended:false});
 withTerrain(terrain,()=>{for(const yaw of [-30,60,150,240])withYaw(yaw,()=>{
  const full=makeHeightField(terrain.width,terrain.height,16,true),local=makeHeightField(2048,2048,16,true,{},null,{x:1536,y:1024});
  for(const [x,y] of [[2200,1800],[2450,1950],[2900,2400]]){
   const p=projectSurface(x,y);
   assert.ok(Math.abs(full.heightAt(p.x,p.y)-local.heightAt(p.x,p.y))<1.1,`${yaw} ${x} ${y}`);
  }
 });});
});
