import {annexProfile} from './cave-annexes.js';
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
const caches=new WeakMap(),earlySurveyCache=new WeakMap();
// The first useful smelting trip must not depend on fighting a distant boss.
// At the original survey depth, a handful of accessible wall leads around
// the starter rooms expose the three complementary basic mineral families.
// These are actual mineralized rock cells with deterministic persistent IDs,
// not quest pickups. Deeper ore fields keep their independent composition.
export function earlyGeologyLeads(layout){
 if(layout.seed===null||(layout.sector??1)!==1)return new Map();
 if(earlySurveyCache.has(layout))return earlySurveyCache.get(layout);
 const {grid,exit}=layout,cols=grid[0].length,rows=grid.length;
 const ex=Math.floor(exit.x/64),ey=Math.floor(exit.y/64),start=ey*cols+ex;
 const queue=[start],dist=new Map([[start,0]]),dirs=[[1,0],[-1,0],[0,1],[0,-1]],faces=new Map();
 for(let i=0;i<queue.length;i++){
  const id=queue[i],x=id%cols,y=Math.floor(id/cols),d=dist.get(id);if(d>11)continue;
  for(const [dx,dy] of dirs){
   const a=x+dx,b=y+dy,k=b*cols+a,ch=grid[b]?.[a];
   if(!ch)continue;
   if(ch==='#'){
    if(a>0&&a<cols-1&&b>0&&b<rows-1&&!(a===ex&&b===ey+1)&&d>=2&&d<=10&&!faces.has(k)&&grid[y][x]==='.')faces.set(k,{id:k,x:a,y:b,fromX:x,fromY:y,d});
   }else if(ch!=='d'&&!dist.has(k)){dist.set(k,d+1);queue.push(k);}
  }
 }
 const candidates=[...faces.values()].sort((a,b)=>a.d-b.d||hash(layout.seed,a.x,a.y)-hash(layout.seed,b.x,b.y)||a.id-b.id);
 const chosen=[],leads=new Map();
 for(const material of ['hematite','resonite','cuprite']){
  const face=candidates.find(p=>!leads.has(p.id)&&chosen.every(q=>Math.hypot(p.x-q.x,p.y-q.y)>=2.2))??candidates.find(p=>!leads.has(p.id));
  if(!face)continue;chosen.push(face);
  leads.set(face.id,{key:material,grade:2+(hash(layout.seed,face.x,face.y)>.82?1:0),distance:face.d,approach:{x:(face.fromX+.5)*64,y:(face.fromY+.5)*64}});
  // One connected cell grows the vein into the host rock. The extra mineral
  // is discovered by actively excavating rather than appearing as loose loot.
  const dx=face.x-face.fromX,dy=face.y-face.fromY,ax=face.x+dx,ay=face.y+dy,neighbor=ay*cols+ax;
  if(ax>0&&ax<cols-1&&ay>0&&ay<rows-1&&grid[ay]?.[ax]==='#'&&!leads.has(neighbor)){
   leads.set(neighbor,{key:material,grade:2,distance:face.d+1,approach:null});
  }
 }
 earlySurveyCache.set(layout,leads);return leads;
}
export function caveOreAt(layout,id){
 if(!layout||!Number.isInteger(id)||id<0)return null;
 let cache=caches.get(layout);if(!cache){cache=new Map();caches.set(layout,cache);}
 if(cache.has(id))return cache.get(id);
 const cols=layout.grid[0].length,x=id%cols,y=Math.floor(id/cols),sector=layout.sector??1;
 if(y>=layout.grid.length||!['#','d'].includes(layout.grid[y][x]))return null;
 const seed=mixSeed((layout.seed??5409)^Math.imul(sector,0x27d4eb2d));
 const families=sector===1?['hematite','cuprite','resonite']:sector===2?['cuprite','resonite','cassiterite','hematite']:sector<=3?['cassiterite','sulfur','resonite','hematite','cuprite']:sector<=6?['hematite','hematite','cuprite','cassiterite','resonite']:sector<=10?['cassiterite','cassiterite','cuprite','sulfur','hematite']:sector<=15?['sulfur','sulfur','cassiterite','resonite','hematite']:sector<=20?['resonite','resonite','hematite','cassiterite','sulfur']:['cassiterite','resonite','sulfur','cuprite','hematite'];
 let type=null,grade=0;
 const early=earlyGeologyLeads(layout).get(id);
 const known=layout.digSites?.findIndex(site=>site.ids.includes(id))??-1;
 const annex=layout.annexes?.find(a=>a.gateId===id||a.mineralIds.includes(id));
 if(early){type=early.key;grade=early.grade;}
 else if(annex){type=annexProfile(annex.kind).family;grade=annex.gateId===id?1:3+(sector>=11?1:0)+(hash(seed,x,y)>.72?1:0);}
 else if(known>=0){type=families[known%families.length];grade=2+(hash(seed,x,y)>.68?1:0)+(sector>=4?1:0)+(sector>=11?1:0);}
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
