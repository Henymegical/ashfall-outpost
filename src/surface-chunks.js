import {INNER_WIDTH,INNER_HEIGHT,FIRST_FRONTIER_WIDTH,FIRST_FRONTIER_HEIGHT} from '../shared/simulation/geography.js';

// Preserve every established material boundary, then divide any farther
// territory into bounded world tiles. IDs depend only on coordinate spans,
// not the order in which the explorer visits them.
export const LEGACY_OUTER_WIDTH=5120,LEGACY_OUTER_HEIGHT=4480,FAR_CHUNK_SPAN=1280;
function axis(size,inner,first,outer){
 const list=[0,...[inner,first,outer].filter(n=>n<size)];
 for(let n=outer+FAR_CHUNK_SPAN;n<size;n+=FAR_CHUNK_SPAN)list.push(n);
 list.push(size);return list;
}
export function surfaceChunks(width,height){
 const xs=axis(width,INNER_WIDTH,FIRST_FRONTIER_WIDTH,LEGACY_OUTER_WIDTH);
 const ys=axis(height,INNER_HEIGHT,FIRST_FRONTIER_HEIGHT,LEGACY_OUTER_HEIGHT);
 const chunks=[];
 for(let j=0;j<ys.length-1;j++)for(let i=0;i<xs.length-1;i++){
  const x=xs[i],y=ys[j],w=xs[i+1]-x,h=ys[j+1]-y;if(w>0&&h>0)chunks.push({id:`${i}-${j}`,i,j,x,y,w,h,outer:i>=2||j>=2,far:i>=3||j>=3});
 }
 return chunks;
}
export function chunkDistance(chunk,position){const dx=Math.max(0,chunk.x-position.x,position.x-chunk.x-chunk.w),dy=Math.max(0,chunk.y-position.y,position.y-chunk.y-chunk.h);return Math.hypot(dx,dy);}
// Conservative world-space radius, independent of the four view directions.
export function groundViewRadius(width,height,zoom){return Math.hypot(width/2,height/Math.SQRT2)/Math.max(.65,zoom||1)+320;}
export function chunksToPrepare(chunks,loaded,position,radius,initial=false){
 if(!position)return [];
 const list=[];for(const c of chunks){if(loaded.has(c.id))continue;const distance=chunkDistance(c,position);if(initial?(!c.outer||distance<=radius):distance<=radius+620)list.push({...c,distance});}
 return list.sort((a,b)=>a.distance-b.distance);
}
// Hysteresis keeps texture upload work away from the visible edge. Never
// retire a visible chunk, and keep the original camp's four materials cached
// until the scene is explicitly disposed.
export function chunksToRetire(chunks,loaded,position,radius){
 if(!position)return [];
 return chunks.filter(c=>c.outer&&loaded.has(c.id)&&chunkDistance(c,position)>radius+1480);
}
