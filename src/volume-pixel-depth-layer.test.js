import test from 'node:test';import assert from 'node:assert/strict';
import {volumePixelStep,volumePixelLayerSize} from './volume-pixel-depth-layer.js';
test('world machinery pixel grid tracks zoom, matches authored normal scale, and does not waste a composite at 1px',()=>{
 const camera={width:1280,height:800,distance:580,scale:768};assert.equal(volumePixelStep(camera),2);assert.deepEqual(volumePixelLayerSize(camera),{step:2,width:640,height:400});
 assert.equal(volumePixelStep({...camera,scale:390}),1);assert.equal(volumePixelStep({...camera,scale:1485}),4);assert.deepEqual(volumePixelLayerSize({...camera,width:1279,height:799}),{step:2,width:640,height:400});assert.equal(volumePixelStep({...camera,scale:100000}),5);
});
