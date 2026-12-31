import test from 'node:test';
import assert from 'node:assert/strict';
import {createVolumeMaterialPixels} from './volume-material.js';
test('rock material is deterministic and has real subtle mineral/stone contrast',()=>{
 const a=createVolumeMaterialPixels(256,7),b=createVolumeMaterialPixels(256,7),c=createVolumeMaterialPixels(256,54);assert.deepEqual(a,b);assert.notDeepEqual(a,c);
 const values=new Set(a.filter((_,i)=>i%4===0));assert.ok(values.size>45);assert.ok(Math.max(...values)-Math.min(...values)>65);
 assert.ok(a.filter((_,i)=>i%4===3).every(v=>v===255));
});
test('ground includes both clustered cool lichen and warm mineral pixels in the actual texture',()=>{
 const pixels=createVolumeMaterialPixels(256,7);let green=0,warm=0;
 for(let i=0;i<pixels.length;i+=4){green+=pixels[i+1]-pixels[i]>25;warm+=pixels[i]-pixels[i+1]>25;}
 assert.ok(green>300&&warm>300);
});
