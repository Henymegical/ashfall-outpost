import test from 'node:test';
import assert from 'node:assert/strict';
import {caveStoneDetailTile,caveStoneValue,applyCaveStoneMaterial,bakeCaveStoneChips} from './cave-floor-material.js';

test('fine cave stone is deterministic and tonally continuous without visible painted plates',()=>{
  const t=caveStoneDetailTile(123);assert.deepEqual(t,caveStoneDetailTile(123));assert.notDeepEqual(t,caveStoneDetailTile(17));
  assert.ok(t.every(v=>Number.isFinite(v)&&Math.abs(v)<=8));
  assert.ok(t.some(v=>v>4)&&t.some(v=>v< -4));
  for(const [x,y] of [[12,63],[185,300],[-5,49]])assert.ok(Math.abs(caveStoneValue(t,x,y)-caveStoneValue(t,x+409.6,y))<1e-6);
});
test('fine stone texture applies only to actual cave floor and leaves solid rock untouched',()=>{
  const w=128,h=64,data=new Uint8ClampedArray(w*h*4).fill(60);
  const layout={grid:[['.','#']],relief:{width:128,heightUnits:64,height:()=>0}};
  applyCaveStoneMaterial(data,w,h,{layout,seed:123,x0:0,y0:0,step:1,c:1,s:0,tilt:1});
  let changed=0;for(let y=0;y<h;y++)for(let x=0;x<w;x++){const k=(y*w+x)*4;if(x>=64)assert.equal(data[k],60);else if(data[k]!==60)changed++;}
  assert.ok(changed>w*h*.3);
});

test('surface-like chips are sparse, deterministic and baked only into walkable floor',()=>{
  const w=512,h=512,layout={grid:Array.from({length:8},()=>Array.from({length:8},(_,x)=>x<4?'.':'#')),relief:{width:512,heightUnits:512,height:()=>0}};
  const opts={layout,seed:123,x0:0,y0:0,step:1,c:1,s:0,tilt:1};
  const paint=()=>{const data=new Uint8ClampedArray(w*h*4).fill(60);const count=bakeCaveStoneChips(data,w,h,opts);return {data,count};};
  const {data,count}=paint();assert.deepEqual(paint(),{data,count});assert.ok(count>5&&count<55);
  let dark=0,light=0;for(let y=0;y<h;y++)for(let x=0;x<w;x++){const k=(y*w+x)*4;if(x>=256)assert.equal(data[k],60);else {dark+=data[k]<60;light+=data[k]>60;}assert.equal(data[k+3],60);}
  assert.ok(dark>0&&light>0);assert.ok(dark+light<w*h*.03);
});
