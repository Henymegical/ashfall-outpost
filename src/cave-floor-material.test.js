import test from 'node:test';
import assert from 'node:assert/strict';
import {caveStoneDetailTile,caveStoneValue,applyCaveStoneMaterial,bakeCaveStoneChips,bakeCaveVentFissures,ventFissure,caveSlopeShadowField,caveShadeCellTone,sampleCaveRough} from './cave-floor-material.js';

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

test('geyser fissures bake locally into the existing ground and respect solid boundaries',()=>{
 const w=192,h=192,layout={grid:[['#','#','#'],['.','h','.'],['.','.','.']]};
 const opts={layout,seed:123,x0:0,y0:0,step:1,c:1,s:0,tilt:1};
 const bake=()=>{const data=new Uint8ClampedArray(w*h*4).fill(60);assert.equal(bakeCaveVentFissures(data,w,h,opts),1);return data;};
 const data=bake();assert.deepEqual(data,bake());
 let changed=0,dark=0;for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const k=(y*w+x)*4;if(y<64||Math.hypot(x+.5-96,y+.5-96)>49)assert.equal(data[k],60);
   else {changed+=data[k]!==60;dark+=data[k]<32;}assert.equal(data[k+3],60);
 }
 assert.ok(changed>600&&dark>50&&changed<w*h*.2);
 const fissure=ventFissure({x:96,y:96});for(const a of fissure.main.slice(2,6))assert.ok(data[(Math.floor(a.y)*w+Math.floor(a.x))*4]<40);
});

test('terrain-cast shadows are absent on flats and stronger on the lee side of a real crest',()=>{
 const grid=Array.from({length:6},()=>Array(6).fill('.'));
 const flat=caveSlopeShadowField({grid,relief:{width:384,heightUnits:384,height:()=>12}});
 for(let x=32;x<352;x+=16)assert.equal(flat(x,192),0);
 const grad=(x,y)=>Math.max(0,40-Math.abs(x-160)*.5);
 const field=caveSlopeShadowField({grid,relief:{width:384,heightUnits:384,height:grad}});
 assert.ok(field(210,192)>.2);assert.equal(field(110,192),0);
 assert.ok(field(210,192)>field(320,192));
});

test('ordered terrain cells interpolate neighbouring shades by coverage instead of random dark speckles',()=>{
 for(const val of [40,42,44,46,48]){
   const tones=[];for(let j=0;j<4;j++)for(let i=0;i<4;i++)tones.push(caveShadeCellTone(val,i,j));
   assert.ok(tones.every(v=>v===Math.floor(val/8)*8||v===Math.ceil(val/8)*8));
   assert.equal(tones.reduce((a,b)=>a+b)/16,val);
 }
 assert.equal(caveShadeCellTone(45,1,2),caveShadeCellTone(45,5,6));
});

test('material strength has no abrupt jump along a 32-unit terrain square boundary',()=>{
 const f=new Float32Array([.88,1.41,.88,1.41]);
 for(const y of [16,32,48])assert.ok(Math.abs(sampleCaveRough(f,2,2,31.99,y)-sampleCaveRough(f,2,2,32.01,y))<.001);
 assert.ok(sampleCaveRough(f,2,2,48,32)>sampleCaveRough(f,2,2,16,32));
});

test('regional fine shade matches the corresponding full material bytes',()=>{
 const width=96,height=96,step=1.6,x0=64,y0=64,c=1,s=0,tilt=1;
 const grid=Array.from({length:6},()=>Array(6).fill('.'));
 const relief={width:384,heightUnits:384,height:(x,y)=>Math.sin(x/72)*8+Math.cos(y/52)*4};
 const baseWidth=48,baseHeight=48,basePixels=new Uint8ClampedArray(baseWidth*baseHeight*4);
 for(let i=0;i<basePixels.length;i+=4){basePixels[i]=70+(i/4%7);basePixels[i+1]=65;basePixels[i+2]=77;basePixels[i+3]=255;}
 const material={layout:{grid,relief},seed:778,x0,y0,step,c,s,tilt,basePixels,baseWidth,baseHeight,sampleStep:3.2};
 const full=new Uint8ClampedArray(width*height*4).fill(75);applyCaveStoneMaterial(full,width,height,material);
 const a=20,b=24,w=32,h=29,regional=new Uint8ClampedArray(w*h*4).fill(75),patchX0=x0+a*step,patchY0=y0+b*step;
 applyCaveStoneMaterial(regional,w,h,{...material,patchX0,patchY0,worldBounds:{left:patchX0-4,top:patchY0-4,right:patchX0+w*step+4,bottom:patchY0+h*step+4}});
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=(y*w+x)*4,j=((y+b)*width+x+a)*4;
  assert.deepEqual([...regional.slice(i,i+4)],[...full.slice(j,j+4)]);
 }
});
