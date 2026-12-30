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
// Index the stable chunk array by its coordinate axes. A 65k world contains
// thousands of tiles, but selection touches only the rectangular local
// window and the small initial compatibility pad; retirement walks loaded IDs.
const chunkIndexes=new WeakMap();
function chunkIndex(chunks){
 let index=chunkIndexes.get(chunks);if(index)return index;
 const rows=[],xs=[],ys=[],byId=new Map(),initial=[];
 for(const c of chunks){(rows[c.j]??=[])[c.i]=c;xs[c.i]={start:c.x,end:c.x+c.w,i:c.i};ys[c.j]={start:c.y,end:c.y+c.h,j:c.j};byId.set(c.id,c);if(!c.outer)initial.push(c);}
 index={rows,xs,ys,byId,initial};chunkIndexes.set(chunks,index);return index;
}
function localChunks(index,position,radius){
 const xs=index.xs.filter(a=>a.end>=position.x-radius&&a.start<=position.x+radius),ys=index.ys.filter(a=>a.end>=position.y-radius&&a.start<=position.y+radius),out=[];
 for(const y of ys)for(const x of xs){const c=index.rows[y.j]?.[x.i];if(c)out.push(c);}
 return out;
}
const rowOrder=(a,b)=>a.j-b.j||a.i-b.i;
export function chunksToPrepare(chunks,loaded,position,radius,initial=false){
 if(!position)return [];
 const index=chunkIndex(chunks),reach=radius+(initial?0:620),list=[],seen=new Set();
 const work=localChunks(index,position,reach);if(initial)work.push(...index.initial);
 for(const c of work){if(loaded.has(c.id)||seen.has(c.id))continue;seen.add(c.id);const distance=chunkDistance(c,position);if(initial?(!c.outer||distance<=radius):distance<=radius+620)list.push({...c,distance});}
 return list.sort((a,b)=>a.distance-b.distance||rowOrder(a,b));
}
// Hysteresis keeps texture upload work away from the visible edge. Never
// retire a visible chunk, and keep the original camp's four materials cached
// until the scene is explicitly disposed.
export function chunksToRetire(chunks,loaded,position,radius){
 if(!position)return [];
 const index=chunkIndex(chunks),out=[];
 for(const id of loaded){const c=index.byId.get(id);if(c?.outer&&chunkDistance(c,position)>radius+1480)out.push(c);}
 return out.sort(rowOrder);
}
