import {uploadOpaqueRegion} from './texture-region.js';
// Pixel data is a full exact material bake produced off the main thread.
// Upload a bounded number of rows before the actor reaches the seam. If
// arrival outruns the stream, finish only its remaining rows.
export function uploadCaveMaterialRows(renderer,tex,pixels,width,height,start,rows){
 const count=Math.max(0,Math.min(rows,height-start));if(!count)return {next:start,mode:'none',bytes:0};
 const ctx=tex.context,im=ctx.createImageData(width,count),offset=start*width*4;
 im.data.set(pixels.subarray(offset,offset+count*width*4));ctx.putImageData(im,0,start);
 return {next:start+count,mode:uploadOpaqueRegion(renderer,tex,im,0,start),bytes:count*width*4};
}
