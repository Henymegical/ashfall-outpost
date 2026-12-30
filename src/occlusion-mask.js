// Immutable sprite coverage is prepared when its pixels are painted, before
// the texture is uploaded to the GPU. Walking behind a prop never has to
// synchronously read a previously uploaded canvas back from the graphics queue.
const masks=new WeakMap();
export function alphaCoverage(rgba){
 const bits=new Uint8Array(rgba.length/4);
 for(let i=0;i<bits.length;i++)bits[i]=+(rgba[i*4+3]>175);
 return bits;
}
export function prepareOcclusionMask(source){
 if(!source?.getContext)return null;
 let mask=masks.get(source);if(mask)return mask;
 const ctx=source.getContext('2d');if(!ctx)return null;
 mask=alphaCoverage(ctx.getImageData(0,0,source.width,source.height).data);
 masks.set(source,mask);return mask;
}
export function spriteCoverage(source){return masks.get(source)??prepareOcclusionMask(source);}
