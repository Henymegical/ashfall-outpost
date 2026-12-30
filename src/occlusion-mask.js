// Immutable sprite coverage is prepared when its pixels are painted, before
// the texture is uploaded to the GPU. Walking behind a prop never has to
// synchronously read a previously uploaded canvas back from the graphics queue.
const masks=new WeakMap();
export function alphaCoverage(rgba){
 const bits=new Uint8Array(rgba.length/4);
 for(let i=0;i<bits.length;i++)bits[i]=+(rgba[i*4+3]>175);
 return bits;
}
// CPU and GPU Canvas source-over may round a few alpha values differently.
// A conservative margin around the threshold uses the original exact readback.
export function coverageNeedsReadback(rgba){
 for(let i=3;i<rgba.length;i+=4)if(rgba[i]>=171&&rgba[i]<=180)return true;
 return false;
}
export function cacheOcclusionMask(source,rgba){
 const mask=alphaCoverage(rgba);masks.set(source,mask);return mask;
}
export function prepareOcclusionMask(source){
 if(!source?.getContext)return null;
 let mask=masks.get(source);if(mask)return mask;
 const ctx=source.getContext('2d');if(!ctx)return null;
 return cacheOcclusionMask(source,ctx.getImageData(0,0,source.width,source.height).data);
}
export function spriteCoverage(source){return masks.get(source)??prepareOcclusionMask(source);}
