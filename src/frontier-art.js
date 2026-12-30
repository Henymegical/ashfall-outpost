import {INNER_WIDTH,INNER_HEIGHT,isFrontier,isRemoteFrontier,EXTENDED_WIDTH,EXTENDED_HEIGHT,REMOTE_CHUNK,remoteHabitat} from '../shared/simulation/geography.js';
const smooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
const ZERO=Object.freeze([0,0,0]);
const PALETTE=Object.freeze({grove:[-7,12,6],basalt:[12,5,-4],shard:[5,0,14],basin:[-11,6,9],spire:[12,1,16],marsh:[-10,15,-3]});
const biomeIndexes=new WeakMap(),BIOME_BUCKET=2048;
function localBiomes(terrain,x,y){
 let index=biomeIndexes.get(terrain);if(!index){index=new Map();for(const site of terrain.frontier?.sites??[]){const d=site.radius*2.13;for(let j=Math.floor((site.y-d)/BIOME_BUCKET);j<=Math.floor((site.y+d)/BIOME_BUCKET);j++)for(let i=Math.floor((site.x-d)/BIOME_BUCKET);i<=Math.floor((site.x+d)/BIOME_BUCKET);i++){const k=i+':'+j;let list=index.get(k);if(!list)index.set(k,list=[]);list.push(site);}}biomeIndexes.set(terrain,index);}return index.get(Math.floor(x/BIOME_BUCKET)+':'+Math.floor(y/BIOME_BUCKET))??[];
}
export function frontierBiome(terrain,x,y){
 if(!isFrontier(x,y)||!terrain.frontier?.sites)return null;
 let best=null,weight=0;
 for(const site of localBiomes(terrain,x,y)){
  if(site.remote&&!isRemoteFrontier(x,y))continue;
  const dx=x-site.x,dy=y-site.y;if(Math.abs(dx)>site.radius*2.13||Math.abs(dy)>site.radius*2.13)continue;
  const d=Math.hypot(dx,dy),u=(1-smooth((d-site.radius*.48)/(site.radius*1.65)))*(site.remote?smooth(Math.max(x-EXTENDED_WIDTH,y-EXTENDED_HEIGHT,0)/480):1);
  if(u>weight){weight=u;best=site;}
 }
 return best?{site:best,weight:weight*smooth(Math.max(x-INNER_WIDTH,y-INNER_HEIGHT)/128)}:null;
}
function remoteTint(terrain,x,y){
 if(!isRemoteFrontier(x,y))return ZERO;
 const step=REMOTE_CHUNK*1.5,u=x/step,v=y/step,i=Math.floor(u),j=Math.floor(v),a=smooth(u-i),b=smooth(v-j),edge=smooth(Math.max(x-EXTENDED_WIDTH,y-EXTENDED_HEIGHT,0)/640);
 const c=(i,j)=>PALETTE[remoteHabitat(terrain.seed,i,j)];
 const colors=[c(i,j),c(i+1,j),c(i,j+1),c(i+1,j+1)];
 return [0,1,2].map(k=>((colors[0][k]*(1-a)+colors[1][k]*a)*(1-b)+(colors[2][k]*(1-a)+colors[3][k]*a)*b)*.83*edge);
}
export function frontierTint(terrain,x,y){
 const b=frontierBiome(terrain,x,y),ambient=remoteTint(terrain,x,y);if(!b)return ambient;
 return PALETTE[b.site.kind].map((n,i)=>n*b.weight*(b.site.remote?1.27:1)+ambient[i]*(1-b.weight));
}
export function frontierArtStyle(terrain,prop,variation){
 const x=prop.x+prop.w/2,y=prop.y+prop.h/2,biome=frontierBiome(terrain,x,y);
 const kind=biome&&biome.weight>=.2?biome.site.kind:isRemoteFrontier(x,y)?remoteHabitat(terrain.seed,Math.floor(x/REMOTE_CHUNK),Math.floor(y/REMOTE_CHUNK)):null;
 if(!kind)return 'standard';
 // Large existing remote footprints become native silhouettes, rather than
 // spawning new collision objects over older roads or saved buildings.
 if(prop.remote){
  if(prop.kind==='crystal'&&prop.w>=56)return 'landmark-quartz';
  if(prop.kind==='tree'&&prop.w>=56)return kind==='marsh'?'landmark-reed':'landmark-canopy';
  if(prop.kind==='rock'&&prop.w>=64&&(kind==='basalt'||kind==='basin'||variation%3!==0))return 'landmark-basalt';
 }

 if(prop.kind==='tree'&&kind==='grove')return variation%2?'sail':'lantern';
 if(prop.kind==='tree'&&kind==='marsh')return 'reed';
 if(prop.kind==='tree'&&kind==='basin')return 'lantern';
 if(prop.kind==='crystal'&&kind==='spire')return 'glass';
 if(prop.kind==='crystal'&&kind==='shard')return 'amethyst';
 if(prop.kind==='rock'&&kind==='basalt')return 'basalt';
 return 'standard';
}
