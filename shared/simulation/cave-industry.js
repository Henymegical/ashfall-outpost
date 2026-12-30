import {caveFreightSite,freightReach,freightResources,loadFreight,FREIGHT_BATCH} from './freight.js';
import {caveCanStand} from './cave-creature-ai.js';
import {wallMineCandidate,rewardExcavation} from './cave-excavation.js';
import {caveOreAt} from './ore-geology.js';
import {FOLLOW_STAGE,FOLLOW_UPGRADE,probeCargoCount,canBufferCut,rememberProbeCut,planProbeFollow,moveProbeFollow} from './cave-probe-follow.js';

export const CABLE_RANGE=144,CABLE_LIMIT=64,PROBE_LIMIT=6,PROBE_TIME=5000,PROBE_RANGE=66,CARRIER_SPEED=120,CARRIER_LIMIT=8;
export const CARRIER_UPGRADE=Object.freeze({mechanism:1,cell:1,wire:1});
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const validPoint=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&p.x>=0&&p.y>=0&&p.x<=8192&&p.y<=8192;
const validId=id=>typeof id==='string'&&id.length>0&&id.length<64;
const cargoOf=raw=>Object.fromEntries(freightResources.filter(k=>Number.isSafeInteger(raw?.[k])&&raw[k]>0).map(k=>[k,Math.min(32,raw[k])]));
const cellId=id=>Number.isSafeInteger(id)&&id>=0&&id<65536;
const validRelocation=r=>r&&validPoint(r)&&cellId(r.targetId)&&Number.isFinite(r.faceX)&&Number.isFinite(r.faceY);
const restoredFollow=p=>{
 const enabled=Boolean(p.followEnabled&&freightResources.includes(p.followKey));
 return {followEnabled:enabled,followKey:enabled?p.followKey:null,cuts:Array.isArray(p.cuts)?[...new Set(p.cuts.filter(cellId))].slice(-24):[],relocation:enabled&&validRelocation(p.relocation)?{x:p.relocation.x,y:p.relocation.y,targetId:p.relocation.targetId,faceX:p.relocation.faceX,faceY:p.relocation.faceY}:null};
};

export function createCaveIndustry(raw={}){
 const nodes=Array.isArray(raw?.nodes)?raw.nodes.filter(n=>validId(n.id)&&validPoint(n)).slice(0,CABLE_LIMIT).map(n=>({id:n.id,x:n.x,y:n.y})):[];
 const probes=Array.isArray(raw?.probes)?raw.probes.filter(p=>validId(p.id)&&validPoint(p)&&Number.isInteger(p.targetId)&&p.targetId>=0).slice(0,PROBE_LIMIT).map(p=>({id:p.id,x:p.x,y:p.y,targetId:p.targetId,faceX:Number(p.faceX)||0,faceY:Number(p.faceY)||0,elapsed:Math.max(0,Math.min(PROBE_TIME,Number(p.elapsed)||0)),completed:Boolean(p.completed),autoEnabled:Boolean(p.autoEnabled),powered:false,status:p.completed?'done':'waiting-power',cargo:cargoOf(p.cargo),...restoredFollow(p)})):[];
 const carriers=Array.isArray(raw?.carriers)?raw.carriers.filter(p=>validId(p.id)&&validId(p.probeId)&&validPoint(p)&&(p.returning||freightResources.includes(p.resource)&&Number.isSafeInteger(p.count)&&p.count>0&&p.count<=FREIGHT_BATCH)).slice(0,CARRIER_LIMIT).map(p=>({id:p.id,probeId:p.probeId,x:p.x,y:p.y,resource:p.returning?'':p.resource,count:p.returning?0:p.count,returning:Boolean(p.returning),status:'waiting-power'})):[];
 const nextId=Math.max(0,Number.isSafeInteger(raw?.nextId)?raw.nextId:0,...[...nodes,...probes,...carriers].map(p=>Number(p.id.split(':').at(-1))||0));
 return {nodes,probes,carriers,nextId,revision:0};
}
export function serializeCaveIndustry(industry){
 return {nextId:industry?.nextId??0,nodes:(industry?.nodes??[]).map(n=>({...n})),probes:(industry?.probes??[]).map(p=>({...p,cargo:{...p.cargo}})),carriers:(industry?.carriers??[]).map(({route,routeKey,...p})=>({...p}))};
}
export function clearCaveCable(layout,veins,a,b){
 const d=distance(a,b),steps=Math.max(1,Math.ceil(d/8));
 for(let n=0;n<=steps;n++)if(!caveCanStand(layout,veins,a.x+(b.x-a.x)*n/steps,a.y+(b.y-a.y)*n/steps,2))return false;
 return true;
}
const topologyCache=new WeakMap();
export function caveIndustryNetwork(layout,industry,veins=[]){
 const prev=topologyCache.get(industry),dug=layout.dug?.size??0;
 if(prev&&prev.layout===layout&&prev.revision===industry.revision&&prev.dug===dug&&prev.veins===veins.length)return prev.network;
 const root={...caveFreightSite(layout),id:'lift'},queue=[root],seen=new Set(['lift']),links=[];
 for(let i=0;i<queue.length;i++)for(const p of industry.nodes){
  const from=queue[i];if(seen.has(p.id)||distance(from,p)>CABLE_RANGE||!clearCaveCable(layout,veins,from,p))continue;
  seen.add(p.id);queue.push(p);links.push({from:from.id,to:p.id,a:{x:from.x,y:from.y},b:{x:p.x,y:p.y}});
 }
 const network={root,connected:seen,points:queue,links};
 topologyCache.set(industry,{layout,revision:industry.revision,dug,veins:veins.length,network});return network;
}
export function caveIndustryLink(layout,industry,veins,point){
 const network=caveIndustryNetwork(layout,industry,veins);
 return network.points.filter(p=>distance(point,p)<=CABLE_RANGE&&clearCaveCable(layout,veins,p,point)).sort((a,b)=>distance(a,point)-distance(b,point))[0]??null;
}
const served=(station,layout)=>Boolean(station&&station.kind==='freight'&&station.hp>0&&freightReach(station)>=layout.sector);
function check(station,layout,player){
 if(player.zone!=='cave')return 'wrong-zone';
 if(!served(station,layout))return 'freight-depth';
 return null;
}
export function placeCaveCable(station,layout,industry,veins,player){
 const error=check(station,layout,player);if(error)return {error};
 if(industry.nodes.length>=CABLE_LIMIT)return {error:'industry-limit'};
 if((player.bag?.wire??0)<1)return {error:'materials'};
 const x=Math.floor(player.x/32)*32+16,y=Math.floor(player.y/32)*32+16;
 const candidates=[[0,0],[16,0],[-16,0],[0,16],[0,-16]].map(([dx,dy])=>({x:x+dx,y:y+dy})).filter(p=>distance(p,player)<35&&caveCanStand(layout,veins,p.x,p.y,5));
 const point=candidates.find(p=>industry.nodes.every(n=>distance(p,n)>=24)&&distance(p,caveFreightSite(layout))>=24&&caveIndustryLink(layout,industry,veins,p));
 if(!point)return {error:'industry-unlinked'};
 player.bag.wire--;industry.nodes.push({...point,id:'cable:'+ ++industry.nextId});industry.revision++;return {error:null,moved:1};
}
export function removeCaveCable(layout,industry,player){
 if(player.zone!=='cave')return {error:'wrong-zone'};
 const node=industry.nodes.filter(p=>distance(p,player)<=PROBE_RANGE).sort((a,b)=>distance(a,player)-distance(b,player))[0];if(!node)return {error:'no-target'};
 industry.nodes.splice(industry.nodes.indexOf(node),1);industry.revision++;player.bag.wire=(player.bag.wire??0)+1;return {error:null,moved:1};
}
export function deployCaveProbe(station,layout,industry,veins,player,targetId){
 const error=check(station,layout,player);if(error)return {error};
 if(industry.probes.length>=PROBE_LIMIT)return {error:'industry-limit'};
 if((player.stock?.caveprobe??0)<1)return {error:'unavailable'};
 if(typeof targetId!=='string'||!targetId.startsWith('wall:'))return {error:'no-resource'};
 const target=wallMineCandidate(layout,player,Number(targetId.slice(5)));if(!target)return {error:'no-resource'};
 const face=target.face,point={x:face.x+face.dx*18,y:face.y+face.dy*18};
 if(!caveCanStand(layout,veins,point.x,point.y,7)||industry.probes.some(p=>distance(p,point)<32)||!caveIndustryLink(layout,industry,veins,point))return {error:'industry-unlinked'};
 if(industry.probes.some(p=>p.targetId===target.id&&!p.completed))return {error:'industry-occupied'};
 player.stock.caveprobe--;industry.probes.push({...point,id:'probe:'+ ++industry.nextId,targetId:target.id,faceX:face.x,faceY:face.y,elapsed:0,completed:false,autoEnabled:false,followEnabled:false,followKey:null,cuts:[],relocation:null,powered:false,status:'waiting-power',cargo:{}});industry.revision++;return {error:null,moved:1};
}
export function takeCaveProbe(layout,industry,player,id,remove=false){
 if(player.zone!=='cave')return {error:'wrong-zone'};
 const p=industry.probes.find(p=>p.id===id);if(!p)return {error:'no-target'};
 if(distance(p,player)>PROBE_RANGE)return {error:'out-of-range'};
 if(remove&&(industry.carriers??[]).some(c=>c.probeId===id&&c.count>0))return {error:'industry-carrier-active'};
 const entries=Object.entries(p.cargo);let moved=0;for(const [k,n] of entries){player.bag[k]=(player.bag[k]??0)+n;moved+=n;}p.cargo={};
 if(remove){industry.probes.splice(industry.probes.indexOf(p),1);industry.carriers=(industry.carriers??[]).filter(c=>c.probeId!==id);player.stock.caveprobe=(player.stock.caveprobe??0)+1;if(p.autoEnabled)for(const [k,n] of Object.entries(CARRIER_UPGRADE))player.bag[k]=(player.bag[k]??0)+n;if(p.followEnabled)for(const [k,n] of Object.entries(FOLLOW_UPGRADE))player.bag[k]=(player.bag[k]??0)+n;industry.revision++;moved+=1;}
 return {error:null,moved};
}
export function upgradeCaveProbe(station,layout,industry,player,id){
 const error=check(station,layout,player);if(error)return {error};
 const p=industry.probes.find(p=>p.id===id);if(!p)return {error:'no-target'};
 if(distance(p,player)>PROBE_RANGE)return {error:'out-of-range'};
 if(p.autoEnabled)return {error:'full'};
 if(Object.entries(CARRIER_UPGRADE).some(([k,n])=>(player.bag?.[k]??0)<n))return {error:'materials'};
 for(const [k,n] of Object.entries(CARRIER_UPGRADE))player.bag[k]-=n;
 p.autoEnabled=true;return {error:null,moved:1};
}
// The guidance module is an earned industrial technology, not a free
// starter-stock capability. Completed basic probes can also be retrofitted.
export function upgradeCaveProbeFollow(station,layout,industry,player,id,stage){
 const error=check(station,layout,player);if(error)return {error};
 const p=industry.probes.find(p=>p.id===id);if(!p)return {error:'no-target'};
 if(distance(p,player)>PROBE_RANGE)return {error:'out-of-range'};
 if(stage<FOLLOW_STAGE||!Number.isInteger(stage))return {error:'research-incomplete'};
 if(p.followEnabled)return {error:'full'};
 const mineral=caveOreAt(layout,p.targetId);if(!mineral)return {error:'no-resource'};
 if(Object.entries(FOLLOW_UPGRADE).some(([k,n])=>(player.bag?.[k]??0)<n))return {error:'materials'};
 for(const [k,n] of Object.entries(FOLLOW_UPGRADE))player.bag[k]-=n;
 p.followEnabled=true;p.followKey=mineral.key;p.cuts??=[];p.relocation=null;
 if(p.completed&&layout.dug.has(p.targetId))rememberProbeCut(p,p.targetId);
 industry.revision++;return {error:null,moved:1};
}
export function takeCaveCarrier(industry,player,id){
 if(player.zone!=='cave')return {error:'wrong-zone'};
 const carrier=(industry.carriers??[]).find(p=>p.id===id);
 if(!carrier)return {error:'no-target'};
 if(distance(carrier,player)>PROBE_RANGE)return {error:'out-of-range'};
 if(!carrier.count)return {error:'unavailable'};
 const moved=carrier.count;player.bag[carrier.resource]=(player.bag[carrier.resource]??0)+moved;
 industry.carriers.splice(industry.carriers.indexOf(carrier),1);return {error:null,moved};
}
function rootRoute(layout,industry,veins,point){
 const network=caveIndustryNetwork(layout,industry,veins),from=caveIndustryLink(layout,industry,veins,point);
 if(!from)return null;
 const points=[{x:point.x,y:point.y}];let node=from;
 if(distance(points.at(-1),node)>.1)points.push({x:node.x,y:node.y});
 while(node.id!=='lift'){
  const link=network.links.find(l=>l.to===node.id);if(!link)return null;
  node=network.points.find(n=>n.id===link.from);if(!node)return null;
  points.push({x:node.x,y:node.y});
 }
 return points;
}
function carrierRoute(layout,industry,veins,carrier){
 const route=rootRoute(layout,industry,veins,carrier);
 if(!route)return null;
 if(!carrier.returning)return route.slice(1);
 const probe=industry.probes.find(p=>p.id===carrier.probeId);if(!probe)return [];
 const toProbe=rootRoute(layout,industry,veins,probe);if(!toProbe)return null;
 // On an intact line the empty capsule runs back along the original guide;
 // after a cut it may physically detour via the root rather than teleport.
 return route.concat(toProbe.slice(0,-1).reverse()).slice(1);
}
function advanceCarriers(station,layout,industry,veins,dt){
 industry.carriers??=[];
 for(const probe of industry.probes){
  if(!probe.autoEnabled||!probe.completed||probe.relocation||!probe.powered||industry.carriers.length>=CARRIER_LIMIT||industry.carriers.some(c=>c.probeId===probe.id))continue;
  const resource=Object.keys(probe.cargo).filter(k=>freightResources.includes(k)&&probe.cargo[k]>0).sort((a,b)=>Number(a==='stone')-Number(b==='stone'))[0];
  if(!resource)continue;
  const route=rootRoute(layout,industry,veins,probe);if(!route)continue;
  const count=Math.min(FREIGHT_BATCH,probe.cargo[resource]);probe.cargo[resource]-=count;if(!probe.cargo[resource])delete probe.cargo[resource];
  industry.carriers.push({id:'carrier:'+ ++industry.nextId,probeId:probe.id,x:probe.x,y:probe.y,resource,count,returning:false,status:'moving',route:route.slice(1),routeKey:null});
 }
 for(const carrier of industry.carriers.slice()){
  if(!served(station,layout)||!station.powered){carrier.status='waiting-power';continue;}
  const routeKey=industry.revision+':'+layout.dug?.size+':'+veins.length;
  if(!carrier.route||carrier.routeKey!==routeKey){carrier.route=carrierRoute(layout,industry,veins,carrier);carrier.routeKey=routeKey;}
  if(!carrier.route){carrier.status='blocked';continue;}
  let remaining=CARRIER_SPEED*dt/1000;carrier.status=carrier.returning?'returning':'moving';
  while(remaining>0&&carrier.route.length){
   const goal=carrier.route[0],length=distance(carrier,goal);
   if(!clearCaveCable(layout,veins,carrier,goal)){carrier.route=null;carrier.status='blocked';break;}
   if(length<=remaining+.001){carrier.x=goal.x;carrier.y=goal.y;remaining-=length;carrier.route.shift();}
   else {carrier.x+=(goal.x-carrier.x)*remaining/length;carrier.y+=(goal.y-carrier.y)*remaining/length;remaining=0;}
  }
  if(!carrier.route||carrier.route.length)continue;
  if(carrier.returning){industry.carriers.splice(industry.carriers.indexOf(carrier),1);continue;}
  const payload={[carrier.resource]:carrier.count},result=loadFreight(station,{x:carrier.x,y:carrier.y,zone:'cave',bag:payload},layout,carrier.resource,carrier.count,true);
  if(result.error){carrier.status=result.error==='freight-busy'?'waiting-lift':result.error==='freight-full'?'waiting-buffer':'blocked';continue;}
  carrier.resource='';carrier.count=0;carrier.returning=true;carrier.route=null;carrier.status='returning';
 }
}
// Returns exact dug tile IDs so solo/coop synchronize the same physical
// collision and wall texture updates. Work continues on an empty floor.
const followPlans=new WeakMap();
export function stepCaveIndustry(station,layout,industry,veins,dt){
 if(!industry||(!industry.probes.length&&!industry.carriers?.length))return [];
 const dug=[];
 for(const probe of industry.probes){
  const linked=point=>Boolean(caveIndustryLink(layout,industry,veins,point));
  const link=linked(probe),power=Boolean(link&&served(station,layout)&&station.powered);
  probe.powered=power;
  if(probe.relocation){
   if(!power){probe.status=link?'waiting-power':'waiting-link';continue;}
   probe.status=moveProbeFollow(layout,veins,probe,industry.probes,linked,dt);continue;
  }
  if(!probe.completed&&layout.dug.has(probe.targetId)){probe.completed=true;rememberProbeCut(probe,probe.targetId);}
  if(probe.completed){
   if(!probe.followEnabled){probe.status='done';continue;}
   if(!power){probe.status=link?'waiting-power':'waiting-link';continue;}
   if(probe.autoEnabled&&(probeCargoCount(probe)>0||industry.carriers?.some(c=>c.probeId===probe.id))){probe.status='waiting-cargo';continue;}
   const signature=JSON.stringify([industry.revision,layout.dug.size,veins.length,probe.targetId,probeCargoCount(probe),industry.probes.map(p=>[p.id,p.targetId,p.completed,p.relocation?.targetId,Math.round(p.x/8),Math.round(p.y/8)])]);
   const old=followPlans.get(probe);let plan=old?.signature===signature?old.plan:null;
   if(!plan){plan=planProbeFollow(layout,veins,probe,industry.probes,linked);followPlans.set(probe,{signature,plan});}
   if(plan.target){probe.relocation={...plan.target};followPlans.delete(probe);}
   probe.status=plan.status;continue;
  }
  if(!power){probe.status='waiting-power';continue;}
  if(!wallMineCandidate(layout,probe,probe.targetId)){probe.status='blocked';continue;}
  if(probe.followEnabled&&!canBufferCut(layout,probe,probe.targetId)){probe.status='waiting-buffer';continue;}
  probe.status='working';probe.elapsed=Math.min(PROBE_TIME,probe.elapsed+dt);
  if(probe.elapsed<PROBE_TIME)continue;
  // Manual mining and another probe cannot both claim a cell. The cut is
  // materialized before its deterministic reward enters the shared pod.
  layout.dug.add(probe.targetId);rewardExcavation(probe.cargo,layout.sector,probe.targetId,layout);dug.push(probe.targetId);rememberProbeCut(probe,probe.targetId);probe.completed=true;probe.status='done';
 }
 advanceCarriers(station,layout,industry,veins,dt);
 return dug;
}
