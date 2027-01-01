import {volumeIndustrialGeologyPlan} from '../shared/simulation/volume-industrial-geology-plan.js';
import {vlength,vsub,vnorm,vscale,vadd,volumeDepth} from '../shared/simulation/planet-volume.js';
import {lineClearVolume} from '../shared/simulation/volume-combat.js';
export const industrialGuideUnlocked=p=>!!p&&(p.testAccess===true||(p.wireDelivered??0)>=4&&(p.mechanismDelivered??0)>=2);
const found=(p,k,n)=>(p?.catalogue?.[k]?.manual??0)+(p?.catalogue?.[k]?.drilled??0)>=n;
export function industrialGuideTarget(world,progress){if(!industrialGuideUnlocked(progress))return null;const bodies=volumeIndustrialGeologyPlan(world);if(!found(progress,'cassiterite',8))return bodies.find(b=>b.material==='cassiterite')??null;if(!found(progress,'sulfur',4))return bodies.find(b=>b.material==='sulfur')??null;return null;}
const dist=(a,b)=>vlength(vsub(a,b));
function sampledRoute(world){const mouth=world.entrances?.[0],branch=mouth?.branches?.find(b=>b.id==='deep');if(!mouth||!branch)return [];const path=[...mouth.tunnel,...branch.path.slice(1)],samples=[];for(let i=0;i<path.length-1;i++){const a=path[i],b=path[i+1],n=Math.ceil(dist(a,b)/36);for(let j=0;j<n;j++)samples.push(vadd(a,vscale(vsub(b,a),j/n)));}samples.push(path.at(-1));return samples;}
function nearest(points,p){let index=-1,value=Infinity;for(let i=0;i<points.length;i++){const d=dist(points[i],p);if(d<value){value=d;index=i;}}return {index,value};}
// Show only a nearby, currently revealed and physically visible portion of
// the existing path. Never trace a straight line through a cave wall or
// display ore coordinates in uncharted space.
export function industrialCaveHint(world,position,progress,aperture,clear=lineClearVolume){
 if(!industrialGuideUnlocked(progress))return null;
 const target=industrialGuideTarget(world,progress);if(!target)return {label:'Образцы собраны · возвращайся к цеху',point:null,material:null};
 const route=sampledRoute(world),here=nearest(route,position),end=nearest(route,target.floor),tin=target.material==='cassiterite',label=tin?'Касситерит · 300–360 м':'Сера · 390–455 м';
 if(here.index<0||here.value>140)return {label:'Нужен спуск за первой шахтой',point:null,material:target.material};
 const depth=volumeDepth(world,position),near=dist(position,target.floor)<115&&Math.abs(depth-volumeDepth(world,target.floor))<85;
 const step=here.index<=end.index?1:-1;
 // The route centreline lies above its floor, so compare lateral distance
 // to real aperture floors with a bounded vertical allowance.
 const wanted=near?target.floor:route[Math.max(0,Math.min(route.length-1,step>0?Math.min(end.index,here.index+3):Math.max(end.index,here.index-3)))];
 const actorEye=vadd(position,vscale(vnorm(position),15)),candidates=[];
 for(const cell of aperture??[]){const p=cell.point??cell,d=dist(p,position);if(d<22||d>155||Math.abs(volumeDepth(world,p)-depth)>100)continue;const score=dist(p,wanted);if(score<=80)candidates.push({p,score});}
 candidates.sort((a,b)=>a.score-b.score);let best=null;
 for(const {p} of candidates.slice(0,12)){const eye=vadd(p,vscale(vnorm(p),15));if(clear(world,actorEye,eye)){best=p;break;}}

 return {label:near?label+' · осмотри стенки':label+' · по проходу',point:best,material:target.material};
}
