import {planetTangentBasis} from '../shared/simulation/planet-camera.js';
import {serializePlanetVolume,vlength,vsub,vdot,vnorm,vscale,vadd} from '../shared/simulation/planet-volume.js';
import {buildingMeshModel} from './building-mesh-models.js';
import {volumeChartAxes} from './volume-chart-art.js';
import {volumeModelPoint} from './volume-building-projection.js';
import {lampLocalRevision} from './volume-lamp-shadow.js';

const MAX_MASKS=24,MAX_BLOCKERS=24;
export function createVolumeLampShadowCache(world){
 const bounds=new Map(),records=new Map();let worker=null,pending=null,token=0,serial=0,workerRevision=-1,closed=false,failed=false,workerMs=0;
 function boxFor(p,point){
  if(['tree','crystal','rock'].includes(p.kind)){const basis=planetTangentBasis(point),height=Math.max(9,Math.min(104,({tree:54,crystal:35,rock:24}[p.kind])*1.25)),radius=Math.max(4,Math.min(30,p.w*.32));return {shape:'ellipsoid',center:vadd(point,vscale(basis.up,height*(p.kind==='tree'?.64:.44))),axes:[basis.right,basis.forward,basis.up],half:[radius,radius,height*(p.kind==='tree'?.39:.44)]};}
  const key=[p.kind,p.w,p.h,p.dir].join(':');let b=bounds.get(key);if(!b){const model=p.view?.volumeRigidPose?.model??buildingMeshModel(p.kind,p.w,p.h,{bodyDir:p.dir});if(!model)return null;const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];for(let i=0;i<model.vertices.length;i+=7)for(let k=0;k<3;k++){lo[k]=Math.min(lo[k],model.vertices[i+k]);hi[k]=Math.max(hi[k],model.vertices[i+k]);}b={lo,hi};if(bounds.size>64)bounds.clear();bounds.set(key,b);}
  const a=p.volumeArtAxes??volumeChartAxes(world,p,point);if(!a)return null;const mid=b.lo.map((v,i)=>(v+b.hi[i])*.5),center=volumeModelPoint(point,a,mid),scale=[vlength(a.chartX),vlength(a.chartY),Math.SQRT2],half=b.lo.map((v,i)=>Math.max(1,(b.hi[i]-v)*.5*scale[i]));return {center,axes:[vnorm(a.chartX),vnorm(a.chartY),vnorm(a.up)],half};
 }
 function nearbyBlockers(request,units,anchor){return units.filter(p=>p!==request.unit&&p.hp!==0&&p.kind!=='belt'&&p.kind!=='deposit').map(p=>({p,point:p.volumeApprox??anchor(p)})).filter(({p,point})=>point&&vlength(vsub(point,request.source))<request.radius*1.4+Math.max(p.w??0,p.h??0)).sort((a,b)=>vlength(vsub(a.point,request.source))-vlength(vsub(b.point,request.source))).slice(0,MAX_BLOCKERS).sort((a,b)=>a.p.x-b.p.x||a.p.y-b.p.y);}
 function start(next,revision,anchor){if(closed||failed||pending||!next)return;
  try{if(!worker){worker=new Worker(new URL('./volume-lamp-shadow-worker.js',import.meta.url),{type:'module'});worker.onmessage=({data})=>{const job=pending;if(!job||data.token!==job.token)return;pending=null;const record=records.get(job.id);if(record?.key===data.key&&data.mask){record.mask={...data.mask,revision:++serial};record.blockedTexels=data.mask.pixels.reduce((n,v)=>n+(v<128?1:0),0);record.ready=true;workerMs=data.ms??0;}else if(data.error){failed=true;console.warn('Lamp shadow mask fallback',data.error);}};worker.onerror=()=>{failed=true;pending=null;worker?.terminate();worker=null;};}
   const request={source:next.request.source,radius:next.request.radius,blockers:next.nearby.map(({p})=>boxFor(p,anchor(p))).filter(Boolean)};pending={id:next.id,token:++token};worker.postMessage({token,key:next.key,seed:world.seed,request,...(workerRevision!==revision?{raw:serializePlanetVolume(world)}:{})});workerRevision=revision;
  }catch{failed=true;pending=null;}
 }
 return {update(requests,units,anchor,revision){
  if(closed||failed||typeof Worker==='undefined')return new Map();const keep=new Set(),results=new Map(),jobs=[];
  for(const a of requests.slice(0,MAX_MASKS)){keep.add(a.id);const nearby=nearbyBlockers(a,units,anchor),key=[...a.source.map(v=>Math.round(v*2)),Math.round(a.radius*2),lampLocalRevision(world,a.source,a.radius),...nearby.map(({p,point})=>[p.kind,p.x,p.y,p.dir,p.w,p.h,...point.map(v=>Math.round(v/2))].join(':'))].join('|');let r=records.get(a.id);
   if(!r||r.key!==key){r={id:a.id,key,mask:r?.mask??null,ready:false,nearby,request:{source:a.source,radius:a.radius}};records.set(a.id,r);}if(r.mask)results.set(a.id,r.mask);if(!r.ready)jobs.push(r);
  }
  for(const id of records.keys())if(!keep.has(id)&&pending?.id!==id)records.delete(id);start(jobs[0],revision,anchor);return results;
 },get metrics(){return {generation:serial,cached:records.size,ready:[...records.values()].filter(r=>r.ready).length,pending:!!pending,blockedTexels:[...records.values()].reduce((n,r)=>n+(r.blockedTexels??0),0),workerMs,failed};},destroy(){closed=true;worker?.terminate();records.clear();bounds.clear();}};
}
