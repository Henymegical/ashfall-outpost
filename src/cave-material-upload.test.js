import test from 'node:test';
import assert from 'node:assert/strict';
import {uploadCaveMaterialRows} from './cave-material-upload.js';
test('exact material rows are written incrementally without skipped or duplicated pixels',()=>{
 const width=7,height=11,pixels=Uint8ClampedArray.from({length:width*height*4},(_,i)=>(i*31+17)%256),back=new Uint8ClampedArray(pixels.length),tex={context:{createImageData:(w,h)=>({width:w,height:h,data:new Uint8ClampedArray(w*h*4)}),putImageData:(im,_x,y)=>back.set(im.data,y*width*4)}};
 let next=0;for(const rows of [3,3,3,3]){const r=uploadCaveMaterialRows(null,tex,pixels,width,height,next,rows);assert.equal(r.mode,'canvas');assert.ok(r.bytes<=3*width*4);next=r.next;}
 assert.equal(next,height);assert.deepEqual(back,pixels);assert.equal(uploadCaveMaterialRows(null,tex,pixels,width,height,next,3).bytes,0);
});
