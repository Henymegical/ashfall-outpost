import {sampleVolumeDensity,volumeDepth,planetSurfaceRadius,volumeChunkKey,vadd,vsub,vscale,vnorm,vlength,vdot} from './planet-volume.js';

// A temporary mining cable hauls a small real basket along the line of
// an already open gallery or an excavated shaft. It never creates a hole,
// teleports material or assumes that an atlas-depth pair is a physical link.
export const VOLUME_HAUL_RADIUS=6;
export const VOLUME_HAUL_CAPACITY=8;
export const VOLUME_HAUL_SPEED=38;
export const VOLUME_HAUL_RAW=Object.freeze(['ore','stone','hematite','resonite','cuprite','crystal','cassiterite','sulfur','ice']);
const selectiveOrders=new Map(VOLUME_HAUL_RAW.map(k=>[k,Object.freeze([k,...VOLUME_HAUL_RAW.filter(other=>other!==k)])]));
export const volumeHaulOrder=material=>selectiveOrders.get(material)??VOLUME_HAUL_RAW;
const valid=p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const amount=n=>Number.isSafeInteger(n)&&n>0?n:0;
const count=b=>VOLUME_HAUL_RAW.reduce((n,k)=>n+amount(b?.[k]),0);
const near=(p,q,r=45)=>valid(p)&&valid(q)&&vlength(vsub(p,q))<=r;
function ringBasis(dir,p){
 const radial=vnorm(p),first=vnorm(cross(dir,Math.abs(vdot(dir,radial))>.93?(Math.abs(dir[0])<.8?[1,0,0]:[0,1,0]):radial));
 return [first,vnorm(cross(dir,first))];
}
function inspectLine(world,points,radius){
 const cumulative=[0],affected=new Set();
 for(let i=1;i<points.length;i++){
  const a=points[i-1],b=points[i],delta=vsub(b,a),length=vlength(delta);
  if(length<1)return {ok:false,reason:'duplicate-anchor',segment:i-1};
  cumulative.push(cumulative.at(-1)+length);
  if(cumulative.at(-1)>1800)return {ok:false,reason:'line-too-long',segment:i-1};
  const dir=vscale(delta,1/length),steps=Math.ceil(length/4),basis=ringBasis(dir,a);
  for(let j=0;j<=steps;j++){
   const p=vadd(a,vscale(delta,j/steps)),samples=[p];
   for(let k=0;k<8;k++){const a=k*Math.PI/4;samples.push(vadd(p,vadd(vscale(basis[0],Math.cos(a)*radius),vscale(basis[1],Math.sin(a)*radius))));}
   for(const at of samples){
    affected.add(volumeChunkKey(at));
    if(sampleVolumeDensity(world,at)>-1)return {ok:false,reason:'rock-in-cable-path',segment:i-1,point:at};
   }
  }
 }
 return {ok:true,cumulative,length:cumulative.at(-1),chunks:[...affected]};
}
export function createVolumeHaulRoute(world,points,{radius=VOLUME_HAUL_RADIUS}={}){
 if(!world||!Array.isArray(points)||points.length<2||points.length>128||!points.every(valid)||!Number.isFinite(radius)||radius<4||radius>10)return {ok:false,reason:'invalid-line'};
 const upperDepth=volumeDepth(world,points[0]),lowerDepth=volumeDepth(world,points.at(-1));
 if(upperDepth>25||upperDepth< -65||lowerDepth<70||lowerDepth>650)return {ok:false,reason:'invalid-landing'};
 const path=points.map(p=>[...p]),result=inspectLine(world,path,radius);
 return result.ok?Object.freeze({...result,cumulative:Object.freeze(result.cumulative),chunks:Object.freeze(result.chunks),points:Object.freeze(path.map(Object.freeze)),radius,upper:path[0],lower:path.at(-1)}):result;
}
// A shorter engineered option: a surface lead to an independently excavated
// radial shaft, then a straight vertical drop. The player supplies neither
// a remote coordinate nor a claimed hole; the lower physical landing fixes
// its radial axis, and the same continuous clearance test rejects solid rock.
export function volumeHaulShaftHead(world,lower){const n=vnorm(lower);return vscale(n,planetSurfaceRadius(world,n)+18);}
export function createVolumeHaulShaftRoute(world,dock,lower,{headClear=true}={}){
 if(!world||!valid(dock)||!valid(lower))return {ok:false,reason:'invalid-line'};
 const head=volumeHaulShaftHead(world,lower),lead=vlength(vsub(head,dock));
 if(!headClear||lead<14||lead>120)return {ok:false,reason:'shaft-head-distance'};
 return createVolumeHaulRoute(world,[dock,head,lower]);
}
export function volumeHaulPosition(route,distance){
 if(!route?.ok)return null;const d=clamp(Number(distance)||0,0,route.length),i=route.cumulative.findIndex((v,j)=>j>0&&v>=d);
 if(i<1)return [...route.lower];
 const from=route.cumulative[i-1],to=route.cumulative[i];return vadd(route.points[i-1],vscale(vsub(route.points[i],route.points[i-1]),(d-from)/(to-from)));
}
export function createVolumeHaulCapsule(route,raw={}){
 if(!route?.ok)return null;
 const mode=['upper','down','lower','up'].includes(raw.mode)?raw.mode:'upper';
 let distance=mode==='upper'?0:mode==='lower'?route.length:clamp(Number(raw.distance)||0,0,route.length);
 const cargo={};let remaining=VOLUME_HAUL_CAPACITY;
 for(const k of VOLUME_HAUL_RAW){const n=Math.min(remaining,amount(raw.cargo?.[k]));if(n){cargo[k]=n;remaining-=n;}}
 const autoCargo={};for(const k of VOLUME_HAUL_RAW){const n=Math.min(amount(raw.autoCargo?.[k]),amount(cargo[k]));if(n)autoCargo[k]=n;}
 return {mode,distance,cargo,autoCargo,blocked:false,reason:null,revision:null};
}
export function callVolumeHaulDown(route,capsule,actorPosition){
 if(!route?.ok||capsule?.mode!=='upper'||count(capsule.cargo)>0||(!near(actorPosition,route.upper)&&!near(actorPosition,route.lower)))return false;
 capsule.mode='down';return true;
}
export function loadVolumeHaul(route,capsule,actorPosition,bag,key,quantity){
 if(!route?.ok||capsule?.mode!=='lower'||!near(actorPosition,route.lower)||!VOLUME_HAUL_RAW.includes(key)||!Number.isSafeInteger(quantity)||quantity<=0)return 0;
 const n=Math.min(quantity,amount(bag?.[key]),VOLUME_HAUL_CAPACITY-count(capsule.cargo));
 if(n>0){bag[key]-=n;capsule.cargo[key]=(capsule.cargo[key]??0)+n;}
 return n;
}
export function unloadVolumeHaulAtLower(route,capsule,actorPosition,bag,key,quantity){
 if(!route?.ok||capsule?.mode!=='lower'||!near(actorPosition,route.lower)||!VOLUME_HAUL_RAW.includes(key)||!Number.isSafeInteger(quantity)||quantity<=0)return 0;
 const n=Math.min(quantity,amount(capsule.cargo[key]));if(n>0){capsule.autoCargo??={};capsule.autoCargo[key]=Math.max(0,Math.min(amount(capsule.autoCargo[key]),amount(capsule.cargo[key]))-n);if(!capsule.autoCargo[key])delete capsule.autoCargo[key];capsule.cargo[key]-=n;bag[key]=amount(bag[key])+n;}return n;
}
export function sendVolumeHaulUp(route,capsule,actorPosition){
 if(!route?.ok||capsule?.mode!=='lower'||!near(actorPosition,route.lower))return false;
 capsule.mode='up';return true;
}
export function advanceVolumeHaul(world,route,capsule,dt,{powered=true,revision=0,upperBuffer=null,bufferCapacity=8,preferredMaterial=null}={}){
 if(!world||!route?.ok||!capsule||!Number.isFinite(dt)||dt<0)return {moved:0,unloaded:0};
 if(revision!==capsule.revision){const check=inspectLine(world,route.points,route.radius);capsule.revision=revision;capsule.blocked=!check.ok;capsule.reason=check.ok?null:check.reason;}
 if(capsule.blocked||!powered)return {moved:0,unloaded:0,blocked:capsule.blocked,reason:capsule.reason};
 const before=capsule.distance;
 if(capsule.mode==='down'){capsule.distance=Math.min(route.length,before+VOLUME_HAUL_SPEED*dt/1000);if(capsule.distance>=route.length)capsule.mode='lower';}
 else if(capsule.mode==='up'){capsule.distance=Math.max(0,before-VOLUME_HAUL_SPEED*dt/1000);if(capsule.distance<=0)capsule.mode='upper';}
 let unloaded=0;const autoUnloaded={};
 if(capsule.mode==='upper'&&upperBuffer){let free=Math.max(0,bufferCapacity-count(upperBuffer));for(const k of volumeHaulOrder(preferredMaterial)){const n=Math.min(free,capsule.cargo[k]??0);if(n>0){capsule.autoCargo??={};const witness=Math.min(n,amount(capsule.autoCargo[k]));if(witness){autoUnloaded[k]=witness;capsule.autoCargo[k]-=witness;if(!capsule.autoCargo[k])delete capsule.autoCargo[k];}capsule.cargo[k]-=n;upperBuffer[k]=(upperBuffer[k]??0)+n;free-=n;unloaded+=n;}}}
 return {moved:Math.abs(capsule.distance-before),unloaded,autoUnloaded,blocked:false,position:volumeHaulPosition(route,capsule.distance)};
}

// A player lays the temporary cable by walking its route. These inputs are
// server-owned actor positions, not proposed client-side route geometry.
// Preserve each tight turn by inserting the last valid chest sample before a
// new straight segment would pass through stone.
const chest=feet=>vadd(feet,vscale(vnorm(feet),15));
export function beginVolumeHaulTrace(world,upper,feet){
 if(!valid(upper)||!valid(feet)||!near(chest(feet),upper,86)||volumeDepth(world,upper)>25)return null;
 const p=chest(feet),points=[[...upper]];
 if(vlength(vsub(p,upper))>=1){if(!inspectLine(world,[upper,p],VOLUME_HAUL_RADIUS).ok)return null;points.push(p);}
 return {points,last:[...p],length:points.length>1?vlength(vsub(p,upper)):0,blocked:null};
}
// A tensioned guide cable is not a GPS breadcrumb trail. Remove only slack
// that can be replaced by a physically open chord, not turns around rock.
// Limit the lookback and chord length so one active trace has bounded work.
function shortenHaulTrace(world,trace,p){
 const points=trace.points,lastIndex=points.length-1;if(lastIndex<1)return false;
 let suffix=vlength(vsub(p,points[lastIndex]));const candidates=[];
 for(let i=lastIndex-1;i>=Math.max(0,lastIndex-8);i--){suffix+=vlength(vsub(points[i+1],points[i]));const chord=vlength(vsub(p,points[i]));if(chord<=180&&suffix-chord>=5)candidates.push({i,chord});}
 for(const {i,chord} of candidates.reverse()){
  const a=points[i];if(world.collideActor?.(a))continue; // do not shortcut through the station chassis
  if(chord>=1){const check=inspectLine(world,[a,p],VOLUME_HAUL_RADIUS);if(!check.ok)continue;
   if(world.collideActor){const steps=Math.ceil(chord/6);let blocked=false;for(let j=1;j<=steps;j++){if(world.collideActor(vadd(a,vscale(vsub(p,a),j/steps)))){blocked=true;break;}}if(blocked)continue;}}
  points.length=i+1;trace.length=0;for(let j=1;j<points.length;j++)trace.length+=vlength(vsub(points[j],points[j-1]));
  if(chord>=24){points.push([...p]);trace.length+=chord;}trace.last=[...p];return true;
 }
 return false;
}
export function appendVolumeHaulTrace(world,trace,feet){
 if(!trace?.points?.length||!valid(feet))return false;
 const p=chest(feet),last=trace.last,anchor=trace.points.at(-1),travel=vlength(vsub(p,last));
 if(trace.blocked){if(travel<=4){trace.blocked=null;return true;}return false;}
 if(travel<.1)return true;
 if(travel>36){trace.blocked='discontinuous-player-path';return false;}
 // Reeling back toward an actual previously laid segment removes a turn
 // instead of laying a second tangled cable or blocking on its own anchor.
 if(vlength(vsub(p,anchor))<1){trace.last=[...p];return true;}
 if(shortenHaulTrace(world,trace,p))return true;
 if(trace.points.length>1){
  const prev=trace.points.at(-2),delta=vsub(anchor,prev),len=vlength(delta), along=vdot(vsub(p,prev),delta)/(len*len),on=vadd(prev,vscale(delta,clamp(along,0,1)));
  if(along>=-.08&&along<.75&&vlength(vsub(p,on))<4){
   trace.points.pop();trace.length=Math.max(0,trace.length-len);trace.last=[...p];return true;
  }
 }
 const direct=inspectLine(world,[anchor,p],VOLUME_HAUL_RADIUS);
 if(direct.ok){
  if(vlength(vsub(p,anchor))>=24){trace.points.push(p);trace.length+=direct.length;}
 }else{
  const prev=vlength(vsub(last,anchor))>=1?inspectLine(world,[anchor,last],VOLUME_HAUL_RADIUS):null;
  const next=inspectLine(world,[last,p],VOLUME_HAUL_RADIUS);
  if(!prev?.ok||!next.ok){trace.blocked='rock-in-cable-path';return false;}
  trace.points.push([...last]);trace.length+=prev.length;
 }
 trace.last=[...p];
 if(trace.length>1800||trace.points.length>126){trace.blocked='line-too-long';return false;}
 return true;
}
// Moving the lower landing is a real cable operation: retain the verified
// upper anchor and existing knots, then reel back or walk a new clear segment.
// The live capsule must be parked before the match exposes this draft.
export function beginVolumeHaulRetarget(world,route,feet){
 if(!route?.ok||!valid(feet)||!near(chest(feet),route.lower,20))return null;
 const trace={points:route.points.map(p=>[...p]),last:[...route.lower],length:route.length,blocked:null};
 return appendVolumeHaulTrace(world,trace,feet)?trace:null;
}
export function finishVolumeHaulTrace(world,trace,feet){
 if(!trace||trace.blocked||!valid(feet)||!near(chest(feet),trace.last,4))return {ok:false,reason:trace?.blocked??'invalid-landing'};
 const points=[...trace.points],end=chest(feet);
 if(vlength(vsub(end,points.at(-1)))>=1)points.push(end);
 return createVolumeHaulRoute(world,points);
}
