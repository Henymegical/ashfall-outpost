import {mixSeed,FRONTIER_WIDTH,FRONTIER_HEIGHT,EXTENDED_WIDTH,EXTENDED_HEIGHT} from './geography.js';
const STEP=32,LIMIT=13,CHUNK=32,MAX_CACHED=96;
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v)),smooth=f=>f*f*(3-2*f),mix=(a,b,t)=>a+(b-a)*t;
const hash=(seed,x,y)=>mixSeed(seed^Math.imul(x,0x2d931f51)^Math.imul(y,0x62a9d9ed))/4294967296;
function noise(seed,x,y,scale){
 const a=x/scale,b=y/scale,i=Math.floor(a),j=Math.floor(b),u=smooth(a-i),v=smooth(b-j);
 return 2*mix(mix(hash(seed,i,j),hash(seed,i+1,j),u),mix(hash(seed,i,j+1),hash(seed,i+1,j+1),u),v)-1;
}
export function geologicalFarHeight(seed,x,y){
 // Bounded derivatives: the maximum component slope of these independent
 // continuous layers is < .21. No arbitrary square height steps at seams.
 const macro=noise(seed,x,y,1300),ridge=noise(seed^0x1856ea31,x,y,640),grade=noise(seed^0x69a23f81,x,y,320),fine=noise(seed^0x2351e125,x,y,192);
 const legacy=clamp(8+macro*44+ridge*25+grade*10+fine*4,-72,96),edge=Math.max(x-EXTENDED_WIDTH,y-EXTENDED_HEIGHT,0);
 if(edge<=0)return legacy;
 const blend=smooth(clamp(edge/1500,0,1)),uplift=noise(seed^0x62a19d3a,x,y,2400)*38+noise(seed^0x37a5bd93,x,y,1100)*16;
 return clamp(legacy+uplift*blend,-112,136);
}
const samplers=new WeakMap();
function rawHeight(terrain,x,y){
 const edge=Math.max(x-FRONTIER_WIDTH,y-FRONTIER_HEIGHT,0),u=clamp(x/STEP,0,FRONTIER_WIDTH/STEP),v=clamp(y/STEP,0,FRONTIER_HEIGHT/STEP),i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j,ii=Math.min(FRONTIER_WIDTH/STEP,i+1),jj=Math.min(FRONTIER_HEIGHT/STEP,j+1);
 const old=mix(mix(terrain.heights[j][i],terrain.heights[j][ii],a),mix(terrain.heights[jj][i],terrain.heights[jj][ii],a),b),blend=smooth(clamp(edge/1280,0,1));
 return mix(old,geologicalFarHeight(terrain.seed,x,y),blend);
}
function makeSampler(terrain){
 const cache=new Map(),pads=(terrain.farDeposits??[]).map(d=>({...d,z:rawHeight(terrain,d.x+d.w/2,d.y+d.h/2)})),padIndex=new Map(),span=STEP*CHUNK;
 for(const p of pads)for(let y=Math.floor((p.y-480)/span);y<=Math.floor((p.y+p.h+480)/span);y++)for(let x=Math.floor((p.x-480)/span);x<=Math.floor((p.x+p.w+480)/span);x++){const key=x+':'+y;let list=padIndex.get(key);if(!list)padIndex.set(key,list=[]);list.push(p);}
 const height=(i,j)=>{
  // Outside-map queries use the nearest terrain vertex, just as before.
  const x=clamp(i*STEP,0,terrain.width),y=clamp(j*STEP,0,terrain.height);
  if(x<=FRONTIER_WIDTH&&y<=FRONTIER_HEIGHT)return terrain.heights[y/STEP][x/STEP];
  let h=rawHeight(terrain,x,y);
  for(const pad of padIndex.get(Math.floor(x/span)+':'+Math.floor(y/span))??[]){
   const d=(Math.max(0,pad.x-x,x-pad.x-pad.w)+Math.max(0,pad.y-y,y-pad.y-pad.h))/STEP;
   if(d<15)h=clamp(h,pad.z-d*LIMIT,pad.z+d*LIMIT);
  }
  return h;
 };
 return {cache,height};
}
export function farVertex(terrain,i,j){
 let state=samplers.get(terrain);if(!state){state=makeSampler(terrain);samplers.set(terrain,state);}
 i=clamp(i,0,terrain.width/STEP);j=clamp(j,0,terrain.height/STEP);
 const cx=Math.floor(i/CHUNK),cy=Math.floor(j/CHUNK),key=cx+','+cy;
 let chunk=state.cache.get(key);
 if(!chunk){
  chunk=new Float64Array(CHUNK*CHUNK);for(let y=0;y<CHUNK;y++)for(let x=0;x<CHUNK;x++)chunk[y*CHUNK+x]=state.height(cx*CHUNK+x,cy*CHUNK+y);
  state.cache.set(key,chunk);
  if(state.cache.size>MAX_CACHED)state.cache.delete(state.cache.keys().next().value);
 }else{
  // LRU touch only once per chunk crossing, not for each raster sample.
  if(state.last!==key){state.cache.delete(key);state.cache.set(key,chunk);}
 }
 state.last=key;return chunk[(j%CHUNK)*CHUNK+i%CHUNK];
}
export const farCacheCount=terrain=>samplers.get(terrain)?.cache.size??0;

// Sparse overview sampling does not populate a thousand-vertex cache just to read one map pixel.
export function farSampleVertex(terrain,i,j){let state=samplers.get(terrain);if(!state){state=makeSampler(terrain);samplers.set(terrain,state);}return state.height(i,j);}
