import {pixelImage} from './pixel-brush.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {alphaCoverage,prepareOcclusionMask,spriteCoverage} from './occlusion-mask.js';
test('prepared sprite mask preserves the exact original alpha threshold',()=>{
 const raw=new Uint8ClampedArray(256*4);for(let i=0;i<256;i++)raw[i*4+3]=i;
 const mask=alphaCoverage(raw);assert.equal(mask.length,256);
 for(let i=0;i<256;i++)assert.equal(mask[i],+(i>175));
});
test('sprite mask is read only once and reused on encounter',()=>{
 let reads=0;const source={width:2,height:1,getContext:()=>({getImageData:()=>{reads++;return {data:new Uint8ClampedArray([0,0,0,0,0,0,0,200])};}})};
 const mask=prepareOcclusionMask(source);assert.deepEqual([...mask],[0,1]);assert.equal(spriteCoverage(source),mask);assert.equal(prepareOcclusionMask(source),mask);assert.equal(reads,1);
});

test('idle atlas preparation paints the actual texture and mask once without creating a scene object',()=>{
 let reads=0,paints=0,refreshes=0,objects=0;const textures=new Map();
 const scene={textures:{exists:key=>textures.has(key),get:key=>textures.get(key),createCanvas(key,width,height){
  const data=new Uint8ClampedArray(width*height*4);data[3]=255;
  const context={translate(){},fillRect(){paints++;},getImageData(){reads++;return {data};}};
  const source={width,height,getContext:()=>context};
  const tex={context,getSourceImage:()=>source,refresh(){refreshes++;},setFilter(){}};textures.set(key,tex);return tex;
 }},add:{image(){objects++;throw Error('texture-only path allocated a scene object');}}};
 const draw=()=>pixelImage(scene,'idle-atlas',0,0,-4,-4,4,4,g=>g.fillStyle(0xffffff).fillRect(-3,-3,3,3),null,true,true);
 const tex=draw();assert.equal(tex,draw());assert.equal(objects,0);assert.equal(paints,1);assert.equal(refreshes,1);assert.equal(reads,1);
 assert.equal(spriteCoverage(tex.getSourceImage())[0],1);
});
