import {addVolumeAutoWitness} from './volume-auto-witness.js';
import {undergroundHeadPlacement,restoreUndergroundHead,undergroundHeadOverlaps} from './volume-underground-head.js';
import {advanceHeadHaulCycle} from './volume-head-haul-cycle.js';
import {recordVolumeCatalogue} from './volume-catalogue.js';
import {recordVolumeEvidence,volumeFeederUnlocked,volumeHeadUnlocked} from './volume-programme.js';
import {beginVolumeHaulTrace,beginVolumeHaulRetarget,appendVolumeHaulTrace,finishVolumeHaulTrace,createVolumeHaulRoute,createVolumeHaulShaftRoute,volumeHaulShaftHead,createVolumeHaulCapsule,callVolumeHaulDown,loadVolumeHaul,unloadVolumeHaulAtLower,sendVolumeHaulUp,advanceVolumeHaul,volumeHaulPosition,VOLUME_HAUL_RAW,VOLUME_HAUL_CAPACITY} from './volume-haul-line.js';
import {vadd,vnorm,vscale,vsub,vlength,volumeDepth} from './planet-volume.js';
import {volumeDistanceToFootprint,volumeUnitCenter} from './volume-grid.js';

// A first-mine temporary guided cable is a single shared physical installation,
// not the old flat world's implicit connection between an entrance and a level.
export const volumeHaulUnlocked=p=>!!p&&(p.testAccess===true||p.deepHematiteReturned>=2&&p.deepGraphiteReturned>=1&&p.ironProduced>=1&&p.ironDelivered>=1);
const chest=p=>vadd(p,vscale(vnorm(p),15));
const cargoCount=b=>VOLUME_HAUL_RAW.reduce((n,k)=>n+(b?.[k]??0),0);
const near=(p,q,r=45)=>vlength(vsub(p,q))<=r;
const stationFor=(match,id)=>{const s=match.unitsById.get(id);return s?.kind==='freight'&&s.volumeGrid&&s.hp>0?s:null;};
const stationAt=(match,link)=>{const s=stationFor(match,link.stationId);if(s&&s.x===link.x&&s.y===link.y)return [link.stationId,s];return [...match.unitsById].find(([,s])=>s.kind==='freight'&&s.volumeGrid&&s.hp>0&&s.x===link.x&&s.y===link.y);};
const answer=error=>({error});
const projectedHead=head=>{if(!head)return null;const {_target,...visible}=head;return visible;};
function restoreTrace(t){
 const valid=p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite);
 if(!t||!Array.isArray(t.points)||t.points.length<1||t.points.length>128||!t.points.every(valid)||!valid(t.last)||typeof t.owner!=='string'||t.owner.length>64||!Number.isFinite(t.length)||t.length<0||t.length>1800)return null;
 return {owner:t.owner,points:t.points.map(p=>[...p]),last:[...t.last],length:t.length,blocked:typeof t.blocked==='string'?t.blocked:null};
}
export function initializeVolumeHaul(match,raw={}){
 match.volumeHaul=null;
 if(!raw||!Number.isSafeInteger(raw.x)||!Number.isSafeInteger(raw.y))return;
 const trace=restoreTrace(raw.trace);
 if(!Array.isArray(raw.points)){if(trace)match.volumeHaul={x:raw.x,y:raw.y,route:null,capsule:null,stationId:stationAt(match,raw)?.[0]??null,trace};return;}

 const route=createVolumeHaulRoute(match.volumeWorld,raw.points);
 // The route may now be blocked by a later edit. Preserve its cargo and
 // original geometry rather than deleting the installation on save/reload.
 if(!route.ok&&route.reason!=='rock-in-cable-path')return;
 let path=route;
 if(!route.ok){const points=raw.points.map(p=>[...p]),cumulative=[0];for(let i=1;i<points.length;i++)cumulative.push(cumulative.at(-1)+vlength(vsub(points[i],points[i-1])));if(cumulative.at(-1)>1800||cumulative.some((n,i)=>i>0&&n<=cumulative[i-1]))return;path={ok:true,points,cumulative,length:cumulative.at(-1),radius:6,upper:points[0],lower:points.at(-1),chunks:[]};}
 const capsule=createVolumeHaulCapsule(path,raw.capsule);if(!capsule)return;
 const restoredHead=restoreUndergroundHead(match.volumeWorld,raw.head);
 const head=restoredHead&&near(chest(restoredHead.base),path.lower,48)?restoredHead:null;
 // Only a draft retaining the exact original upper anchor and an empty parked
 // basket can survive a reload. Invalid draft data never destroys the old line.
 const relocating=Boolean(raw.relocating&&trace&&!head&&capsule.mode==='upper'&&cargoCount(capsule.cargo)===0&&near(trace.points[0],path.upper,.01));
 match.volumeHaul={x:raw.x,y:raw.y,route:path,capsule,trace:relocating?trace:null,relocating,head,routeType:raw.routeType==='shaft'?'shaft':'gallery',stationId:stationAt(match,raw)?.[0]??null};
}
export function serializeVolumeHaul(match){const h=match.volumeHaul;return h?.route?{x:h.x,y:h.y,points:h.route.points,routeType:h.routeType??'gallery',head:projectedHead(h.head),capsule:{mode:h.capsule.mode,distance:h.capsule.distance,cargo:h.capsule.cargo,autoCargo:h.capsule.autoCargo},...(h.relocating&&h.trace?{trace:h.trace,relocating:true}:{})}:h?.trace?{x:h.x,y:h.y,trace:h.trace}:null;}
export function projectVolumeHaul(match){
 const h=match.volumeHaul;if(!h)return null;const t=h.trace,r=h.route,c=h.capsule,station=stationAt(match,h)?.[1];
 return {x:h.x,y:h.y,stationId:h.stationId,owner:t?.owner??null,relocating:Boolean(h.relocating),routeType:h.routeType??null,head:projectedHead(h.head),points:t?.points??r?.points??[],tip:t?.last??null,length:t?.length??r?.length??0,blocked:t?Boolean(t.blocked):Boolean(c?.blocked),reason:t?t.blocked:c?.reason??null,powered:!!station?.powered,mode:t?'trace':c?.mode??'trace',position:r&&c?volumeHaulPosition(r,c.distance):null,distance:c?.distance??0,cargo:c?.cargo??{},upperBuffer:station?Object.fromEntries(VOLUME_HAUL_RAW.filter(k=>station[k]>0).map(k=>[k,station[k]])):{} };
}
export function parseVolumeHaulCommand(raw){
 if(raw.type!=='volume-haul'||!Number.isSafeInteger(raw.id)||raw.id<1)return null;
 const action=raw.action;if(!['begin','begin-retarget','finish','finish-shaft','cancel','call','load','unload','send','install-head','head-toggle','head-take','head-remove'].includes(action))return null;
 if(action==='install-head'&&(!Array.isArray(raw.direction)||raw.direction.length!==3||!raw.direction.every(Number.isFinite)||vlength(raw.direction)<.8||vlength(raw.direction)>1.2))return null;
 if(action==='begin'&&(typeof raw.stationId!=='string'||raw.stationId.length>64))return null;
 if(['load','unload'].includes(action)&&(!VOLUME_HAUL_RAW.includes(raw.resource)||!Number.isSafeInteger(raw.quantity)||raw.quantity<1||raw.quantity>VOLUME_HAUL_CAPACITY))return null;
 return {type:raw.type,id:raw.id,action,...(action==='begin'?{stationId:raw.stationId}:{}),...(action==='install-head'?{direction:vnorm(raw.direction)}:{}),...(['load','unload'].includes(action)?{resource:raw.resource,quantity:raw.quantity}:{})};
}
export function commandVolumeHaul(match,player,command){
 const actor=player.volumeActor;if(!actor||!player.connected)return answer('unavailable');
 const world=match.volumeWorld,feet=actor.position,p=chest(feet);let h=match.volumeHaul;
 if(command.action==='begin'){
  if(!volumeHaulUnlocked(match.research.volume)||h)return answer('haul-unavailable');
  const s=stationFor(match,command.stationId);if(!s||volumeDepth(world,feet)>22||volumeDistanceToFootprint(feet,s,world.radius)>42)return answer('out-of-range');
  const center=volumeUnitCenter(world,s,{accurate:true});if(!center)return answer('haul-station-missing');const dock=vadd(center,vscale(vnorm(center),26));
  const trace=beginVolumeHaulTrace(world,dock,feet);if(!trace)return answer('haul-blocked');
  match.volumeHaul={x:s.x,y:s.y,stationId:command.stationId,route:null,capsule:null,trace:{...trace,owner:player.id}};return answer(null);
 }
 if(!h)return answer('haul-unavailable');
 if(h.trace){
  const cancel=()=>{if(h.relocating){h.trace=null;h.relocating=false;}else match.volumeHaul=null;return answer(null);};
  if(h.trace.owner!==player.id){if(command.action==='cancel'&&!match.players.get(h.trace.owner)?.connected&&near(p,h.trace.points[0]))return cancel();return answer('haul-owner');}
  if(command.action==='cancel')return cancel();
  if(!['finish','finish-shaft'].includes(command.action))return answer('haul-unavailable');
  if(h.relocating&&command.action!=='finish')return answer('haul-unavailable');
  if(h.relocating&&!actor.grounded)return answer('no-stable-foundation');
  let route;if(command.action==='finish-shaft'){
   const station=stationAt(match,h)?.[1];if(!station)return answer('haul-station-missing');
   const head=volumeHaulShaftHead(world,p),headClear=volumeDistanceToFootprint(head,station,world.radius)>=14;
   route=createVolumeHaulShaftRoute(world,h.trace.points[0],p,{headClear});
  }else{if(!appendVolumeHaulTrace(world,h.trace,feet))return answer('haul-blocked');route=finishVolumeHaulTrace(world,h.trace,feet);}
  if(!route.ok)return answer(route.reason);
  h.route=route;h.routeType=command.action==='finish-shaft'?'shaft':'gallery';h.capsule=createVolumeHaulCapsule(route);h.trace=null;h.relocating=false;return answer(null);
 }
 const {route,capsule}=h;
 if(command.action==='begin-retarget'){
  if(!volumeFeederUnlocked(match.research.volume))return answer('haul-retarget-unavailable');
  if(h.head||capsule.mode!=='upper'||cargoCount(capsule.cargo)>0)return answer('haul-retarget-busy');
  if(!actor.grounded||!near(p,route.lower,20))return answer('out-of-range');
  if(!stationAt(match,h))return answer('haul-station-missing');
  const trace=beginVolumeHaulRetarget(world,route,feet);if(!trace)return answer('haul-blocked');
  h.trace={...trace,owner:player.id};h.relocating=true;return answer(null);
 }
 if(command.action==='install-head'){
  const head=undergroundHeadPlacement(world,actor,{lower:route.lower,hasHead:!!h.head,stock:player.stock.drill,unlocked:volumeHeadUnlocked(match.research.volume)},command.direction);if(!head.ok)return answer(head.reason);const {firstCut,...installed}=head;h.head=installed;player.stock.drill--;return answer(null);
 }
 if(['head-toggle','head-take','head-remove'].includes(command.action)){
  const head=h.head;if(!head||!near(feet,head.base,40))return answer('out-of-range');
  if(command.action==='head-toggle'){head.enabled=!head.enabled;return answer(null);}
  if(command.action==='head-take'){let moved=0;for(const k of VOLUME_HAUL_RAW){const n=head.buffer[k]??0;if(n>0){player.bag[k]=(player.bag[k]??0)+n;head.buffer[k]=0;if(head.witness)delete head.witness[k];moved+=n;}}return {error:moved?null:'haul-busy',moved};}
  if(cargoCount(head.buffer)>0)return answer('haul-busy');h.head=null;player.stock.drill++;return answer(null);
 }
 if(command.action==='cancel'){
  if(h.head||!near(p,route.upper)||capsule.mode!=='upper'||cargoCount(capsule.cargo)>0)return answer('haul-busy');match.volumeHaul=null;return answer(null);
 }
 if(!stationAt(match,h))return answer('haul-station-missing');
 if(command.action==='call')return answer(callVolumeHaulDown(route,capsule,p)?null:'haul-busy');
 if(command.action==='send')return answer(sendVolumeHaulUp(route,capsule,p)?null:'haul-busy');
 if(command.action==='load'||command.action==='unload'){
  const moved=(command.action==='load'?loadVolumeHaul:unloadVolumeHaulAtLower)(route,capsule,p,player.bag,command.resource,command.quantity);return {error:moved?null:'haul-busy',moved};
 }
 return answer('haul-unavailable');
}
export function stepVolumeHaulTrace(match,player){const t=match.volumeHaul?.trace;if(!t||t.owner!==player.id)return;if(t.blocked||vlength(vsub(chest(player.volumeActor.position),t.last))>=3)appendVolumeHaulTrace(match.volumeWorld,t,player.volumeActor.position);}
export function advanceVolumeHaulMatch(match,dt){
 const h=match.volumeHaul;if(!h?.route)return;
 const [id,station]=stationAt(match,h)??[];h.stationId=id??null;
 // A destroyed station holds the capsule in place. Rebuilding at the original
 // coordinates restores the route, never teleports its loaded cargo.
 if(h.head&&!h.head.collisionActive&&[...match.players.values()].filter(p=>p.connected&&p.volumeActor).every(p=>!undergroundHeadOverlaps(h.head,p.volumeActor.position,24)))h.head.collisionActive=true;
 if(!station)return;
 const buffer=Object.fromEntries(VOLUME_HAUL_RAW.map(k=>[k,station[k]??0]));if(match.powerOverride)h.capsule.autoCargo={};
 const revision=h.route.chunks?.length?h.route.chunks.map(id=>match.volumeWorld.revisions.get(id)??0).join(','):match.volumeRevision;
 let result;if(h.head){const cycle=advanceHeadHaulCycle(match.volumeWorld,h.route,h.capsule,h.head,buffer,dt,{powered:station.powered,revision,witness:!match.powerOverride});result=cycle.haul??advanceVolumeHaul(match.volumeWorld,h.route,h.capsule,dt,{powered:station.powered,revision,upperBuffer:buffer,bufferCapacity:8});if(cycle.error)h.head.reason=cycle.error;if(cycle.cut?.changed){for(const id of cycle.cut.dirty)match.volumeUpdates.add(id);match.volumeRevision++;if(!match.powerOverride){recordVolumeEvidence(match.research.volume,'drilled',Object.values(cycle.cut.reward).reduce((a,b)=>a+b,0));recordVolumeCatalogue(match.research.volume,match.volumeWorld,cycle.cut.samples,'drilled');}const samples=(cycle.cut.samples??[]).slice(0,12);h.head.impact={point:cycle.cut.point,normal:vscale(h.head.axis,-1),material:cycle.cut.material,samplePoints:samples.map(p=>p.point),sampleMaterials:samples.map(p=>p.material),at:match.time};}}else result=advanceVolumeHaul(match.volumeWorld,h.route,h.capsule,dt,{powered:station.powered,revision,upperBuffer:buffer,bufferCapacity:8});
 if(!result)return;
 if(result.unloaded>0){for(const k of VOLUME_HAUL_RAW)station[k]=buffer[k]??0;station.pulse=6;if(!match.powerOverride){recordVolumeEvidence(match.research.volume,'haulMaterialDelivered',result.unloaded);for(const [k,n] of Object.entries(result.autoUnloaded??{})){addVolumeAutoWitness(station,k,n);recordVolumeEvidence(match.research.volume,'autoHauled',n);if(k==='hematite')recordVolumeEvidence(match.research.volume,'autoHematiteDelivered',n);if(k==='resonite')recordVolumeEvidence(match.research.volume,'autoGraphiteDelivered',n);}}}
}
export function volumeHaulBuildError(match,p){
 if(!volumeHaulUnlocked(match.research.volume)||match.units.some(s=>s.kind==='freight'&&s.volumeGrid&&s.hp>0))return 'haul-unavailable';
 const h=match.volumeHaul;if(h&&(h.x!==p.x||h.y!==p.y))return 'haul-station-missing';return null;
}
export function volumeHaulDemolishError(match,p){const h=match.volumeHaul;if(!h||h.x!==p.x||h.y!==p.y)return null;return 'haul-busy';}
