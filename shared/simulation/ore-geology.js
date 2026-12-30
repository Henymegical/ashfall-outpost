import {mixSeed} from './geography.js';
import {MATERIALS} from './materials.js';
const smooth=x=>x*x*(3-2*x);
const hash=(seed,x,y)=>mixSeed(seed^Math.imul(x,0x45d9f3b)^Math.imul(y,0x119de1f3))/4294967296;
function field(seed,x,y,scale){
 const u=x/scale,v=y/scale,i=Math.floor(u),j=Math.floor(v),a=smooth(u-i),b=smooth(v-j);
 return (hash(seed,i,j)*(1-a)+hash(seed,i+1,j)*a)*(1-b)+(hash(seed,i,j+1)*(1-a)+hash(seed,i+1,j+1)*a)*b;
}
// A coherent vein field in world coordinates, not arbitrary id%N loot.
// The first authored excavation deposits are accessible early geological
// leads; their material composition is tied to deterministic site identity.
const caches=new WeakMap();
export function caveOreAt(layout,id){
 if(!layout||!Number.isInteger(id)||id<0)return null;
 let cache=caches.get(layout);if(!cache){cache=new Map();caches.set(layout,cache);}
 if(cache.has(id))return cache.get(id);
 const cols=layout.grid[0].length,x=id%cols,y=Math.floor(id/cols),sector=layout.sector??1;
 if(y>=layout.grid.length||!['#','d'].includes(layout.grid[y][x]))return null;
 const seed=mixSeed((layout.seed??5409)^Math.imul(sector,0x27d4eb2d));
 const families=sector===1?['hematite','cuprite','resonite']:sector===2?['cuprite','resonite','cassiterite','hematite']:sector<=3?['cassiterite','sulfur','resonite','hematite','cuprite']:sector<=6?['hematite','hematite','cuprite','cassiterite','resonite']:sector<=10?['cassiterite','cassiterite','cuprite','sulfur','hematite']:sector<=15?['sulfur','sulfur','cassiterite','resonite','hematite']:sector<=20?['resonite','resonite','hematite','cassiterite','sulfur']:['cassiterite','resonite','sulfur','cuprite','hematite'];
 let type=null,grade=0;
 const known=layout.digSites?.findIndex(site=>site.ids.includes(id))??-1;
 if(known>=0){type=families[known%families.length];grade=2+(hash(seed,x,y)>.68?1:0)+(sector>=4?1:0)+(sector>=11?1:0);}
 else{
  // Domain warped layers with a broad mineral threshold produce contiguous
  // clusters and occasional rich pockets, but most walls remain host rock.
  const a=field(seed,x,y,6),b=field(seed^0x7d63ac,x+3,y-2,3.8),c=field(seed^0x8422,x,y,8);
  const concentration=a*.72+b*.28;
  if(concentration>.72){type=families[Math.min(families.length-1,Math.floor(c*families.length))];grade=1+(concentration>.82?1:0)+(sector>=3?1:0)+(sector>=11?1:0);}
 }
 const result=type?Object.freeze({key:type,name:MATERIALS[type].name,color:MATERIALS[type].color,grade}):null;
 cache.set(id,result);return result;
}
export function geologicalExcavationReward(layout,id){
 const ore=caveOreAt(layout,id),stone=2+(id%3===0?1:0);
 return ore?{stone,[ore.key]:ore.grade}:{stone};
}
