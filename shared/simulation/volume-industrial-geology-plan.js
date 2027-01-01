// First-planet geological expedition. This read-only
// survey finds reachable exposed sidewalls in the existing deep branch;
// it does not change rock or grant resources.
import {baseVolumeDensity,volumeDepth,vadd,vsub,vscale,vnorm,vdot,vlength} from './planet-volume.js';
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const cache=new Map();
function locate(world,path,target,radii,material,avoid=[]){
 const candidates=[];for(let i=0;i<path.length-1;i++){
  const a=path[i],b=path[i+1],axis=vnorm(vsub(b,a));
  for(const t of [.18,.35,.55,.72,.90]){
   const air=vadd(a,vscale(vsub(b,a),t)),up=vnorm(air),horizontal=vnorm(vsub(axis,vscale(up,vdot(axis,up)))),side=vnorm(cross(up,horizontal));if(baseVolumeDensity(world,air)>=-4)continue;
   let floor=null;for(let q=0;q<125;q+=3){const p=vadd(air,vscale(up,-q));if(baseVolumeDensity(world,p)>=4){floor=vadd(p,vscale(up,9));break;}}if(!floor)continue;
   const head=vadd(floor,vscale(up,16));if(baseVolumeDensity(world,head)>-3)continue;
   for(const dir of [vnorm(vadd(vscale(up,.12),side)),vnorm(vadd(vscale(up,.12),vscale(side,-1))),side,vscale(side,-1),vnorm(vadd(vscale(up,.42),side)),vnorm(vadd(vscale(up,.42),vscale(side,-1)))]){
    for(let q=12;q<=83;q+=3){const p=vadd(head,vscale(dir,q));if(baseVolumeDensity(world,p)<4)continue;const d=volumeDepth(world,p);if(d>265&&d<520&&avoid.every(o=>vlength(vsub(o.contact,p))>140))candidates.push({score:Math.abs(d-target)+q*.32,air:head,floor,contact:p,dir,horizontal,d});break;}
   }
  }
 }
 candidates.sort((a,b)=>a.score-b.score);const best=candidates[0];if(!best)return null;let axis=vnorm(vsub(best.horizontal,vscale(best.dir,vdot(best.horizontal,best.dir))));if(vlength(axis)<.5)axis=vnorm(cross(best.dir,[0,0,1]));const across=vnorm(cross(best.dir,axis));return {material,center:vadd(best.contact,vscale(best.dir,12)),contact:best.contact,air:best.air,floor:best.floor,axes:[axis,across,best.dir],radii};
}
export function volumeIndustrialGeologyPlan(world){if(cache.has(world.seed))return cache.get(world.seed);const path=world.entrances[0]?.branches?.find(b=>b.id==='deep')?.path;if(!path)return [];const tin=locate(world,path.slice(0,4),330,[78,52,36],'cassiterite'),sulfur=locate(world,path.slice(2),420,[72,48,33],'sulfur',tin?[tin]:[]);const result=Object.freeze([tin,sulfur].filter(Boolean).map(b=>Object.freeze({...b,center:Object.freeze(b.center),contact:Object.freeze(b.contact),air:Object.freeze(b.air),floor:Object.freeze(b.floor),axes:Object.freeze(b.axes.map(Object.freeze)),radii:Object.freeze(b.radii)})));cache.set(world.seed,result);if(cache.size>32)cache.delete(cache.keys().next().value);return result;}
