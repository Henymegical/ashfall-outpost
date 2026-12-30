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
