import {recordResearch} from './ground-research.js';
import {MATERIALS} from './materials.js';
// Game-world cargo capsules (no wheels, no teleportation). A source dock
// charges a finite cargo flight; its real payload stays in the carrier until
// arrival, return or local recovery. Stations share one bounded buffer.
export const DOCK_STAGE=4,DOCK_BUFFER=16,DOCK_BATCH=8,DOCK_CHARGE_MS=3000,DOCK_SPEED=300,DOCK_RANGE=24576,DOCK_LONG_RANGE=65000,MAX_SURFACE_CARRIERS=64,DOCK_RESEARCH_RANGE=700;
export const dockMaterials=Object.freeze(Object.keys(MATERIALS).filter(k=>k!=='medgel'));
export const dockKey=p=>'dock:'+p.x+':'+p.y;
const validKey=id=>typeof id==='string'&&/^dock:\d{1,5}:\d{1,5}$/.test(id)&&id.split(':').slice(1).every(v=>Number(v)<65536);
const validPosition=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&p.x>=0&&p.y>=0&&p.x<=65536&&p.y<=65536;
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const center=d=>({x:d.x+d.w/2,y:d.y+d.h/2});
const live=p=>p?.kind==='dock'&&p.hp>0;
const powered=p=>live(p)&&p.powered&&p.enabled!==false;
export const dockCargo=p=>dockMaterials.reduce((n,k)=>n+(p?.[k]??0),0);
export const dockFree=p=>Math.max(0,DOCK_BUFFER-dockCargo(p));
export const dockRange=stage=>stage>=8?DOCK_LONG_RANGE:DOCK_RANGE;
export function configureDockRoute(units,source,target,stage){
 if(!live(source))return {error:'no-target'};
 if(!Number.isInteger(stage)||stage<DOCK_STAGE)return {error:'research-incomplete'};
 if(target===''){source.routeTo='';return {error:null};}
 if(!validKey(target))return {error:'unavailable'};
 const dest=units.find(p=>live(p)&&dockKey(p)===target);
 if(!dest||source===dest)return {error:'no-target'};
 if(distance(center(source),center(dest))>dockRange(stage))return {error:'route-too-far'};
 source.routeTo=target;return {error:null};
}
export function createSurfaceTransport(raw={}){
 const ids=new Set(),sources=new Set(),carriers=[];
 for(const p of Array.isArray(raw?.carriers)?raw.carriers:[]){
  if(carriers.length>=MAX_SURFACE_CARRIERS)break;
  if(typeof p.id!=='string'||!/^surface-cargo:\d+$/.test(p.id)||ids.has(p.id)||!validKey(p.source)||sources.has(p.source)||!validKey(p.target)||!validPosition(p)||!Number.isSafeInteger(p.count)||p.count<0||p.count>DOCK_BATCH||p.count>0&&!dockMaterials.includes(p.resource))continue;
  ids.add(p.id);sources.add(p.source);carriers.push({id:p.id,source:p.source,target:p.target,x:p.x,y:p.y,resource:p.count?p.resource:'',count:p.count,returning:Boolean(p.returning||!p.count),status:['outbound','returning','waiting-power','waiting-buffer','stranded'].includes(p.status)?p.status:'outbound'});
 }
 const nextId=Math.max(0,Number.isSafeInteger(raw?.nextId)?raw.nextId:0,...carriers.map(p=>Number(p.id.split(':').at(-1))||0));
 return {nextId,carriers};
}
export const serializeSurfaceTransport=state=>({nextId:state?.nextId??0,carriers:(state?.carriers??[]).map(p=>({...p}))});
export const activeDockCarrier=(state,dock)=>state?.carriers?.find(c=>c.source===dockKey(dock))??null;
export function nearbyRecoverableCargo(state,position,range=66){
 return (state?.carriers??[]).filter(c=>c.count>0&&['waiting-power','waiting-buffer','stranded'].includes(c.status)&&distance(c,position)<=range).sort((a,b)=>distance(a,position)-distance(b,position))[0]??null;
}
export function recoverSurfaceCargo(state,player,id){
 if(player.zone&&player.zone!=='surface')return {error:'wrong-zone'};
 const c=state?.carriers?.find(p=>p.id===id);if(!c)return {error:'no-target'};
 if(c!==nearbyRecoverableCargo({carriers:[c]},player))return {error:'out-of-range'};
 const count=c.count;player.bag[c.resource]=(player.bag[c.resource]??0)+count;c.resource='';c.count=0;c.returning=true;c.status='returning';return {error:null,moved:count};
}
export function stepSurfaceTransport(units,state,dt,research=null){
 if(!state)return {changed:false,launched:0,delivered:0};const docks=units.filter(live),byKey=new Map(docks.map(d=>[dockKey(d),d]));
 let changed=false,launched=0,delivered=0;
 for(const c of state.carriers.slice()){
  const source=byKey.get(c.source);let dest=byKey.get(c.returning?c.source:c.target);
  // A destroyed receiving dock redirects the existing loaded capsule back to
  // its source. If no dock remains, the real load stays recoverable in place.
  if(!dest&&!c.returning&&source){c.returning=true;dest=source;changed=true;}
  if(!dest){if(!c.count){state.carriers.splice(state.carriers.indexOf(c),1);changed=true;}else c.status='stranded';continue;}
  const at=center(dest),d=distance(c,at),step=Math.min(d,DOCK_SPEED*Math.max(0,dt)/1000);
  c.status=c.returning?'returning':'outbound';
  if(d>.001){c.x+=(at.x-c.x)*step/d;c.y+=(at.y-c.y)*step/d;if(d>step+.001)continue;}
  if(!powered(dest)){c.status='waiting-power';continue;}
  if(c.count){
   const quantity=Math.min(c.count,dockFree(dest));
   if(quantity>0){dest[c.resource]=(dest[c.resource]??0)+quantity;c.count-=quantity;dest.pulse=6;delivered+=quantity;changed=true;
    if(!c.returning){const [,sx,sy]=c.source.split(':').map(Number),[,tx,ty]=c.target.split(':').map(Number);if(Math.hypot(sx-tx,sy-ty)>=DOCK_RESEARCH_RANGE)recordResearch(research,'surfaceFreight',quantity);}}
   if(c.count){c.status='waiting-buffer';continue;}
   c.resource='';
  }
  if(c.returning){state.carriers.splice(state.carriers.indexOf(c),1);changed=true;}
  else if(source){c.returning=true;c.status='returning';changed=true;}
  else{state.carriers.splice(state.carriers.indexOf(c),1);changed=true;}
 }
 const busy=new Set(state.carriers.map(p=>p.source));
 for(const source of docks){
  if(state.carriers.length>=MAX_SURFACE_CARRIERS)break;
  const key=dockKey(source),dest=byKey.get(source.routeTo),resource=source.filter;
  if(!powered(source)||!powered(dest)||source===dest||busy.has(key)||source.elapsed<DOCK_CHARGE_MS||!dockMaterials.includes(resource))continue;
  const count=Math.min(DOCK_BATCH,source[resource]??0,dockFree(dest));if(count<=0)continue;
  source[resource]-=count;source.elapsed=0;source.pulse=6;
  state.carriers.push({id:'surface-cargo:'+ ++state.nextId,source:key,target:dockKey(dest),...center(source),resource,count,returning:false,status:'outbound'});
  busy.add(key);launched++;changed=true;
 }
 return {changed,launched,delivered};
}
