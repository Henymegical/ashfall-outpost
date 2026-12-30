import {REMOTE_CHUNK,EXTENDED_WIDTH,EXTENDED_HEIGHT,CONTINENT_WIDTH,CONTINENT_HEIGHT,isRemoteFrontier,remoteHabitat,mixSeed,randomSource} from './geography.js';
import {surfaceOreMaterial} from './surface-geology.js';
import {naturalResources,propId,createOreCells} from './world.js';
const CHUNK=REMOTE_CHUNK;
const key=(x,y)=>x+':'+y;
const validChunk=(terrain,x,y)=>Number.isInteger(x)&&Number.isInteger(y)&&x>=0&&y>=0&&x*CHUNK<terrain.width&&y*CHUNK<terrain.height&&isRemoteFrontier(x*CHUNK,y*CHUNK);
const overlaps=(a,b,pad=0)=>a.x<b.x+b.w+pad&&a.x+a.w+pad>b.x&&a.y<b.y+b.h+pad&&a.y+a.h+pad>b.y;
function chunkDeposits(terrain,cx,cy){
 const bounds={x:cx*CHUNK,y:cy*CHUNK,w:CHUNK,h:CHUNK};
 return (terrain.remoteDeposits??[]).filter(d=>overlaps(d,bounds,64));
}
// Stable chunk ownership. Natural props are kept clear of cross-chunk
// boundaries by a real spatial margin; ore cells own their exact coordinates.
export function remoteChunkProps(terrain,cx,cy){
 if(!validChunk(terrain,cx,cy))return [];
 const x0=cx*CHUNK,y0=cy*CHUNK,width=Math.min(CHUNK,terrain.width-x0),height=Math.min(CHUNK,terrain.height-y0);
 const deposits=chunkDeposits(terrain,cx,cy),ores=deposits.flatMap(field=>createOreCells(field).map(p=>({...p,remote:true,material:surfaceOreMaterial(terrain.seed,field,p)}))).filter(p=>Math.floor(p.x/CHUNK)===cx&&Math.floor(p.y/CHUNK)===cy);
 const props=ores.slice(),occupied=deposits.slice();
 const rng=randomSource(mixSeed(terrain.seed^Math.imul(cx+1,0x3fb7c169)^Math.imul(cy+1,0x56b924df))),habitat=remoteHabitat(terrain.seed,cx,cy);
 const sites=(terrain.frontier?.sites??[]).filter(s=>s.remote&&Math.hypot(Math.max(0,x0-s.x,s.x-x0-width),Math.max(0,y0-s.y,s.y-y0-height))<s.radius+64);
 const chooseFamily=h=>h==='grove'||h==='marsh'?'tree':h==='spire'||h==='shard'?'crystal':'rock';
 const place=(x,y,w,kind)=>{
  x=Math.round(x);y=Math.round(y);const h=Math.round(w*.77),p={x,y,w,h,kind,hp:naturalResources[kind].hp,remote:true};
  if(x<x0+40||y<y0+40||x+w>x0+width-40||y+h>y0+height-40||occupied.some(o=>overlaps(p,o,30)))return;
  occupied.push(p);props.push(p);
 };
 for(let i=0;i<4;i++){
  const cx=x0+160+rng()*(width-320),cy=y0+160+rng()*(height-320),kind=chooseFamily(habitat);
  for(let n=0;n<9;n++){
   const a=rng()*Math.PI*2,r=Math.sqrt(rng())*152,w=28+Math.floor(rng()*8)*4;
   place(cx+Math.cos(a)*r,cy+Math.sin(a)*r,n===0?w+20:w,rng()<.8?kind:rng()<.6?'rock':'tree');
  }
 }
 for(const s of sites){
  const rr=randomSource(mixSeed(terrain.seed^Math.imul(s.x,173)^Math.imul(s.y,191)^Math.imul(cx+1,0x31415)^Math.imul(cy+1,0x6b177)));
  for(let i=0;i<40;i++){const a=rr()*Math.PI*2,r=s.radius*Math.sqrt(rr()),w=32+Math.floor(rr()*9)*4;place(s.x+Math.cos(a)*r,s.y+Math.sin(a)*r,i%11===0?w+20:w,rr()<.86?chooseFamily(s.kind):'rock');}
 }
 return props;
}
// Local environmental hazards are generated with the same actual chunk
// geometry used for collision. They never spawn inside a tree, deposit or
// neighboring hazard and remain stable on every visit.
export function remoteChunkHazards(terrain,cx,cy,props=remoteChunkProps(terrain,cx,cy)){
 const sites=(terrain.frontier?.sites??[]).filter(s=>s.remote&&['spire','marsh'].includes(s.kind)&&Math.floor(s.x/CHUNK)===cx&&Math.floor(s.y/CHUNK)===cy),result=[];
 const bounds={x:cx*CHUNK,y:cy*CHUNK,w:CHUNK,h:CHUNK};
 for(const site of sites){
  const r=randomSource(mixSeed(terrain.seed^Math.imul(site.x,173)^Math.imul(site.y,191)^0x4ab57221)),kind=site.kind==='spire'?'discharge':'plume',period=kind==='discharge'?6100:7300;
  const start=r()*Math.PI*2;
  for(let i=0;i<2;i++){
   for(let n=0;n<36;n++){
    const a=start+i*Math.PI+n*2.399963,reach=88+Math.floor(n/8)*27,x=Math.round(site.x+Math.cos(a)*reach),y=Math.round(site.y+Math.sin(a)*reach);
    if(x<bounds.x+64||y<bounds.y+64||x>bounds.x+bounds.w-64||y>bounds.y+bounds.h-64)continue;
    const footprint={x:x-40,y:y-40,w:80,h:80};if(props.some(p=>overlaps(footprint,p,8))||result.some(h=>Math.hypot(h.x-x,h.y-y)<125))continue;
    result.push({id:`remote-hazard:${site.id}:${i}`,site:site.id,kind,x,y,offset:Math.floor(r()*period)});break;
   }
  }
 }
 return result;
}
const cleanMap=raw=>Object.fromEntries(Object.entries(raw??{}).filter(([id,v])=>typeof id==='string'&&id.length<80&&Number.isInteger(v)&&v>=0&&v<=48));
export function createRemoteWorld(terrain,saved={}){
 return {terrain,chunks:new Map(),hazards:new Map(),natural:cleanMap(saved.natural),reserves:cleanMap(saved.reserves),signature:''};
}
function remember(world,p){
 const id=propId(p);
 if(p.kind==='deposit'){if(p.reserve!==48)world.reserves[id]=p.reserve;else delete world.reserves[id];}
 else if(p.hp!==naturalResources[p.kind].hp)world.natural[id]=Math.max(0,p.hp);else delete world.natural[id];
}
export function recordRemoteProp(world,p){if(world&&p.remote)remember(world,p);}
export function remoteSavedState(world){
 if(!world)return {natural:{},reserves:{}};
 for(const props of world.chunks.values())for(const p of props)remember(world,p);
 return {natural:{...world.natural},reserves:{...world.reserves}};
}
export function remoteChunkSet(terrain,points,margin=1){
 const ids=new Map();
 for(const p of points??[]){
  if(!p||!Number.isFinite(p.x)||!Number.isFinite(p.y))continue;
  const cx=Math.floor(p.x/CHUNK),cy=Math.floor(p.y/CHUNK);
  for(let y=cy-margin;y<=cy+margin;y++)for(let x=cx-margin;x<=cx+margin;x++)if(validChunk(terrain,x,y))ids.set(key(x,y),{x,y});
 }
 return ids;
}
// Only active chunks have concrete prop objects. Mutations are sparse and
// persist across a chunk's retirement, a save, or an authoritative snapshot.
export function reconcileRemoteWorld(world,points,margin=1){
 const wanted=remoteChunkSet(world.terrain,points,margin),signature=[...wanted.keys()].sort().join(',');
 if(signature===world.signature)return {added:[],removed:[],changed:false};
 world.signature=signature;const added=[],removed=[];
 for(const [id,props] of [...world.chunks])if(!wanted.has(id)){
  for(const p of props){remember(world,p);removed.push(p);}world.chunks.delete(id);world.hazards.delete(id);
 }
 for(const [id,{x,y}] of wanted){
  if(world.chunks.has(id))continue;
  const props=remoteChunkProps(world.terrain,x,y);
  for(const p of props){const id=propId(p);if(p.kind==='deposit')p.reserve=world.reserves[id]??48;else p.hp=world.natural[id]??naturalResources[p.kind].hp;added.push(p);}
  world.chunks.set(id,props);world.hazards.set(id,remoteChunkHazards(world.terrain,x,y,props));
 }
 return {added,removed,changed:true};
}
export function remoteWorldActiveCount(world){return [...world.chunks.values()].reduce((n,p)=>n+p.length,0);}

export const activeRemoteHazards=world=>world?[...world.hazards.values()].flat():[];
