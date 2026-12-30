import {INNER_WIDTH,INNER_HEIGHT,isFrontier} from '../shared/simulation/geography.js';
const smooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
const ZERO=Object.freeze([0,0,0]);
const PALETTE=Object.freeze({grove:[-7,12,6],basalt:[12,5,-4],shard:[5,0,14],basin:[-11,6,9],spire:[12,1,16],marsh:[-10,15,-3]});
export function frontierBiome(terrain,x,y){
 if(!isFrontier(x,y)||!terrain.frontier?.sites)return null;
 let best=null,weight=0;
 for(const site of terrain.frontier.sites){
  const dx=x-site.x,dy=y-site.y;if(Math.abs(dx)>site.radius*2.13||Math.abs(dy)>site.radius*2.13)continue;
  const d=Math.hypot(dx,dy),u=1-smooth((d-site.radius*.48)/(site.radius*1.65));
  if(u>weight){weight=u;best=site;}
 }
 return best?{site:best,weight:weight*smooth(Math.max(x-INNER_WIDTH,y-INNER_HEIGHT)/128)}:null;
}
export function frontierTint(terrain,x,y){
 const b=frontierBiome(terrain,x,y);if(!b)return ZERO;
 return PALETTE[b.site.kind].map(n=>n*b.weight);
}
export function frontierArtStyle(terrain,prop,variation){
 const biome=frontierBiome(terrain,prop.x+prop.w/2,prop.y+prop.h/2);
 if(!biome||biome.weight<.2)return 'standard';
 if(prop.kind==='tree'&&biome.site.kind==='grove')return variation%2?'sail':'lantern';
 if(prop.kind==='tree'&&biome.site.kind==='marsh')return 'reed';
 if(prop.kind==='tree'&&biome.site.kind==='basin')return 'lantern';
 if(prop.kind==='crystal'&&biome.site.kind==='spire')return 'glass';
 if(prop.kind==='crystal'&&biome.site.kind==='shard')return 'amethyst';
 if(prop.kind==='rock'&&biome.site.kind==='basalt')return 'basalt';
 return 'standard';
}
