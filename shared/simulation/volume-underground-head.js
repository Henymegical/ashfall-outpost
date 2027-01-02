import {vadd,vnorm,vscale,vsub,vlength,vdot,volumeDepth,volumeGeology,sampleVolumeDensity,sampleVolumeDensityAfterCut,canExcavateVolume,excavateVolume,volumeExcavationRewardBound,volumeTemperature,VOLUME_MAX_DIG_HEAT,VOLUME_CHUNK,VOLUME_VOXEL,createVolumeLocalDensitySampler} from './planet-volume.js';
import {raycastVolume} from './planet-volume-mesh.js';
import {planetTangentBasis} from './planet-camera.js';

// Experimental portable sidewall head: the four supports belong to the same
// physical floor forever. The telescopic cutter extends only into reachable
// rock along its mounted axis; it never teleports or follows a deep seam.
export const HEAD_CAPACITY=16,HEAD_REACH=156,HEAD_RADIUS=22,HEAD_CYCLE=3500;
const supported=(world,p)=>sampleVolumeDensity(world,p)>1;
const minerals=new Set(['hematite','resonite','cuprite','cassiterite','ore','stone','crystal','sulfur','ice']);
const amount=n=>Number.isSafeInteger(n)&&n>0?n:0;
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const count=b=>Object.values(b??{}).reduce((a,b)=>a+amount(b),0);
const valid=p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite);
const clear=(sample,a,b)=>{const d=vsub(b,a),steps=Math.max(1,Math.ceil(vlength(d)/4));for(let i=0;i<=steps;i++)if(sample(vadd(a,vscale(d,i/steps)))>0)return false;return true;};
// A portable chassis has real local collision in the cave, not a projected
// atlas footprint. It becomes solid only after the placing explorer steps clear.
export function undergroundHeadOverlaps(head,position,clearance=21){
 if(!head?.base||!valid(position))return false;const up=vnorm(head.base),delta=vsub(position,head.base),vertical=vdot(delta,up);if(vertical< -12||vertical>23)return false;return vlength(vsub(delta,vscale(up,vertical)))<clearance;
}
export function withUndergroundHeadCollision(surface,getHead){
 const collide=position=>Boolean(surface?.(position))||Boolean(getHead()?.collisionActive&&undergroundHeadOverlaps(getHead(),position));
 collide.contact=(position,reach=9.4)=>{const ground=surface?.contact?.(position,reach);if(ground)return ground;const h=getHead();if(!h?.collisionActive||!undergroundHeadOverlaps(h,position,12+reach))return null;const up=vnorm(h.base),delta=vsub(position,h.base),flat=vsub(delta,vscale(up,vdot(delta,up))),d=vlength(flat);return d>.01?{normal:vscale(flat,1/d),distance:Math.max(0,d-12),prop:null}:null;};return collide;
}
function feetSupports(world,base){
 const frame=planetTangentBasis(base),out=[];
 for(const a of [-1,1])for(const b of [-1,1]){
  const p=vadd(base,vadd(vscale(frame.right,a*6),vscale(frame.forward,b*6)));let foot=null;
  for(let d=-3;d<=17;d+=2){const q=vadd(p,vscale(frame.up,-d));if(supported(world,q)){foot=q;break;}}
  if(!foot)return null;out.push(foot);
 }
 return out;
}
export function createUndergroundHead(world,base,direction){
 if(!world||!valid(base)||!valid(direction)||vlength(direction)<.8||volumeDepth(world,base)<70)return {ok:false,reason:'invalid-head-placement'};
 const axis=vnorm(direction),up=vnorm(base);if(Math.abs(vdot(axis,up))>.72)return {ok:false,reason:'mount-on-sidewall'};
 const origin=vadd(base,vscale(up,16)),hit=raycastVolume(world,origin,axis,76);
 if(!hit||!minerals.has(hit.material)||vlength(vsub(hit.point,base))<22)return {ok:false,reason:'no-reachable-mineral-face'};
 const feet=feetSupports(world,base);if(!feet)return {ok:false,reason:'no-stable-foundation'};
 return {ok:true,base:[...base],origin,axis,feet,firstContact:[...hit.point],material:hit.material,side:vnorm(cross(axis,up)),rise:vnorm(cross(vnorm(cross(axis,up)),axis)),lane:0,buffer:{},witness:{},elapsed:0,collisionActive:false,enabled:true,process:null,reason:null,cutDistance:0};
}
// The exact placement gate is shared by the authoritative command and its
// client preview. The server still repeats it with its own live actor/terrain.
export function undergroundHeadPlacement(world,actor,{lower,hasHead=false,stock=0,unlocked=false}={},direction){
 if(!lower)return {ok:false,reason:'haul-unavailable'};
 if(hasHead||!stock||!unlocked)return {ok:false,reason:'head-unavailable'};
 if(!actor?.grounded||vlength(vsub(vadd(actor.position,vscale(vnorm(actor.position),15)),lower))>48)return {ok:false,reason:'out-of-range'};
 const head=createUndergroundHead(world,actor.position,direction);if(!head.ok)return head;
 // A visible face and four feet are necessary, but the first actual
 // safe cutter sweep is the final placement gate. Return its material
 // and point to the preview without promising the rest of the vein.
 const firstCut=undergroundHeadTarget(world,head);return firstCut.error?{ok:false,reason:firstCut.error}: {...head,firstCut};
}
// Save geometry is explicit and finite; a depleted vein or missing support
// must not discard the head or move its base during reload.
export function restoreUndergroundHead(world,raw){
 if(!raw?.ok||!valid(raw.base)||!valid(raw.origin)||!valid(raw.axis)||!valid(raw.firstContact)||!valid(raw.side)||!valid(raw.rise)||!Array.isArray(raw.feet)||raw.feet.length!==4||!raw.feet.every(valid)||volumeDepth(world,raw.base)<70||volumeDepth(world,raw.base)>700)return null;
 if(vlength(vsub(raw.origin,raw.base))>24||raw.feet.some(p=>vlength(vsub(p,raw.base))>32)||Math.abs(vlength(raw.axis)-1)>.05||Math.abs(vlength(raw.side)-1)>.05||Math.abs(vlength(raw.rise)-1)>.05)return null;
 const buffer={};let remaining=HEAD_CAPACITY;for(const k of minerals){const n=Math.min(remaining,amount(raw.buffer?.[k]));if(n){buffer[k]=n;remaining-=n;}}
 const witness={};for(const k of minerals){const n=Math.min(amount(raw.witness?.[k]),amount(buffer[k]));if(n)witness[k]=n;}
 return {ok:true,base:[...raw.base],origin:[...raw.origin],axis:[...raw.axis],firstContact:[...raw.firstContact],side:[...raw.side],rise:[...raw.rise],feet:raw.feet.map(p=>[...p]),material:minerals.has(raw.material)?raw.material:'stone',lane:Number.isInteger(raw.lane)?Math.max(0,Math.min(34,raw.lane)):0,buffer,witness,elapsed:Math.max(0,Math.min(HEAD_CYCLE,Number(raw.elapsed)||0)),collisionActive:raw.collisionActive===true,enabled:raw.enabled!==false,process:null,reason:null,cutDistance:Math.max(0,Math.min(HEAD_REACH+5,Number(raw.cutDistance)||0))};
}
export function undergroundHeadTarget(world,head,preferMaterial=true){
 if(!head?.ok)return {error:'foundation-lost'};const sample=createVolumeLocalDensitySampler(world);if(!head.feet.every(p=>sample(p)>1))return {error:'foundation-lost'};
 // The anchored linear carriage translates the bit across a compact face.
 // Every lane begins at the mount, stops at its first intact rock, and
 // is cut sequentially; no isolated remote voxel is selected.
 let protectedSupport=false,fallback=null;const offsets=[0,-16,16,-32,32,-48,48],levels=[0,16,32,48,-16],lanes=offsets.flatMap(x=>levels.map(y=>[x,y]));
 for(let k=0;k<lanes.length;k++){
  const lane=(head.lane+k)%lanes.length,[x,y]=lanes[lane],o=vadd(head.origin,vadd(vscale(head.side,x),vscale(head.rise,y)));
  if(!clear(sample,head.origin,o)||!clear(sample,o,vadd(o,vscale(head.axis,16))))continue;
  for(let d=20;d<=HEAD_REACH;d+=4){const point=vadd(o,vscale(head.axis,d));if(sample(point)<4)continue;const center=vadd(point,vscale(head.axis,5));if(vlength(vsub(center,head.base))<28||head.feet.some(q=>vlength(vsub(q,center))<HEAD_RADIUS+4))break;if(volumeTemperature(world,center)>VOLUME_MAX_DIG_HEAT)break;if(!canExcavateVolume(world,center,HEAD_RADIUS))continue;if(head.feet.some(q=>sampleVolumeDensityAfterCut(world,q,center,HEAD_RADIUS)<=1)){protectedSupport=true;break;}const candidate={point:center,distance:d+5,material:volumeGeology(world,center),lane};
   // The machine can choose another accessible carriage lane, but it
   // never skips a solid obstruction within a lane. Prefer the selected
   // mineral among actual first safe cuts; fall back to byproducts only
   // when no immediate cut of the selected material is available.
   if(!preferMaterial||candidate.material===head.material)return candidate;fallback??=candidate;break;}
 }
 return fallback??{error:protectedSupport?'foundation-protected':'vein-exhausted-or-out-of-reach'};
}
// A depleted anchored cutter has no reason to scan all 35 physical lanes
// at 20 Hz until terrain near its carriage actually changes. Keep this
// read-only result outside the save/cargo object; remote surface mining
// cannot invalidate it unnecessarily. The conservative box includes all
// translated origins, the full axial reach, cutter radius and density cells.
const blockedTargets=new WeakMap();
function rememberBlocked(world,head,result){
 if(!result.error)return result;
 const extent=HEAD_REACH+HEAD_RADIUS+2*VOLUME_VOXEL+96,lo=head.origin.map(p=>Math.floor((p-extent)/VOLUME_CHUNK)),hi=head.origin.map(p=>Math.floor((p+extent)/VOLUME_CHUNK)),revisions=[];
 for(let z=lo[2];z<=hi[2];z++)for(let y=lo[1];y<=hi[1];y++)for(let x=lo[0];x<=hi[0];x++){const id=x+':'+y+':'+z;revisions.push([id,world.revisions.get(id)??0]);}
 blockedTargets.set(head,{world,lane:head.lane,edits:world.edits,revisionMap:world.revisions,size:world.edits.size,revisions,result});return result;
}
function targetAfterTerrainChange(world,head){
 const cached=blockedTargets.get(head);
 if(cached&&cached.world===world&&cached.lane===head.lane&&cached.edits===world.edits&&cached.revisionMap===world.revisions&&cached.size<=world.edits.size&&cached.revisions.every(([id,n])=>(world.revisions.get(id)??0)===n))return cached.result;
 blockedTargets.delete(head);return rememberBlocked(world,head,undergroundHeadTarget(world,head));
}
export function advanceUndergroundHead(world,head,dt,{powered=true,pathReady=true,witness=true}={}){
 if(!head?.ok||!head.enabled||!powered||!pathReady){if(head?.ok)head.reason=!powered?'no-power':!pathReady?'cable-blocked':'disabled';return {changed:0};}
 const occupied=count(head.buffer),free=HEAD_CAPACITY-occupied;if(free<=0){head.reason='buffer-full';return {changed:0};}
 if(!head.feet.every(p=>supported(world,p))){blockedTargets.delete(head);head.reason='foundation-lost';head.elapsed=0;head._target=null;return {changed:0};}
 let target=head._target;if(!target){target=targetAfterTerrainChange(world,head);if(target.error){head.reason=target.error;head.elapsed=0;head.process=null;return {changed:0};}target.rewardBound=volumeExcavationRewardBound(world,target.point,HEAD_RADIUS);head._target=target;}
 if(target.rewardBound>free){head.reason='buffer-full';return {changed:0};}
 head.reason=null;head.process=target.material;head.visualTarget={point:[...target.point],lane:target.lane,distance:target.distance,material:target.material};head.elapsed+=dt;if(head.elapsed<HEAD_CYCLE)return {changed:0};
 target=rememberBlocked(world,head,undergroundHeadTarget(world,head));head._target=null;if(target.error){head.reason=target.error;head.elapsed=0;return {changed:0};}
 // The world might have been edited during the cutting cycle. Re-check the
 // actual target before committing, and reserve room for every possible cell.
 target.rewardBound=volumeExcavationRewardBound(world,target.point,HEAD_RADIUS);if(target.rewardBound>free){head._target=target;head.elapsed=HEAD_CYCLE;head.reason='buffer-full';return {changed:0};}
 head.elapsed-=HEAD_CYCLE;const r=excavateVolume(world,target.point,HEAD_RADIUS);if(r.error){head.reason=r.error;return {changed:0};}const total=count(r.reward);if(total>free)throw Error('Physical head exceeds reserved buffer');
 head.buffer??={};head.witness??={};for(const [k,n] of Object.entries(r.reward)){head.buffer[k]=amount(head.buffer[k])+n;if(witness)head.witness[k]=amount(head.witness[k])+n;}head.cutDistance=target.distance;head.lane=target.lane;
 return {...r,material:target.material,point:target.point};
}
