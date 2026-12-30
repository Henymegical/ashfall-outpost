import {INNER_WIDTH,INNER_HEIGHT,FIRST_FRONTIER_WIDTH,FIRST_FRONTIER_HEIGHT} from '../shared/simulation/geography.js';

// Keep the familiar four terrain tiles resident. Only the newly added outer
// ring needs lazy preparation; each texture remains bounded and shares a
// small margin at the seam. Geometry is still the exact global height field.
export function surfaceChunks(width,height){
 const xs=[0,INNER_WIDTH,...(width>FIRST_FRONTIER_WIDTH?[FIRST_FRONTIER_WIDTH]:[]),width];
 const ys=[0,INNER_HEIGHT,...(height>FIRST_FRONTIER_HEIGHT?[FIRST_FRONTIER_HEIGHT]:[]),height];
 const chunks=[];
 for(let j=0;j<ys.length-1;j++)for(let i=0;i<xs.length-1;i++){
  const x=xs[i],y=ys[j],w=xs[i+1]-x,h=ys[j+1]-y;if(w>0&&h>0)chunks.push({id:`${i}-${j}`,i,j,x,y,w,h,outer:i>=2||j>=2});
 }
 return chunks;
}
export function chunkDistance(chunk,position){const dx=Math.max(0,chunk.x-position.x,position.x-chunk.x-chunk.w),dy=Math.max(0,chunk.y-position.y,position.y-chunk.y-chunk.h);return Math.hypot(dx,dy);}
// Conservative world-space radius, independent of the four view directions.
export function groundViewRadius(width,height,zoom){return Math.hypot(width/2,height/Math.SQRT2)/Math.max(.65,zoom||1)+320;}
export function chunksToPrepare(chunks,loaded,position,radius,initial=false){
 if(!position)return [];
 const list=chunks.filter(c=>!loaded.has(c.id)).map(c=>({...c,distance:chunkDistance(c,position)})).sort((a,b)=>a.distance-b.distance);
 return initial?list.filter(c=>!c.outer||c.distance<=radius):list.filter(c=>c.distance<=radius+620);
}
