import {VOLUME_VOXEL,sampleVolumeDensity,createVolumeLocalDensitySampler,createVolumeSharedDensitySampler,volumeGuaranteedAirRadius,volumeChunkKey,vnorm,vscale,vadd,vsub,vdot} from '../shared/simulation/planet-volume.js';
import {planetScreenRay} from '../shared/simulation/planet-camera.js';
import {raycastVolumeContact} from '../shared/simulation/planet-volume-mesh.js';
// Streaming selection needs a cell key, not a cursor-accurate contact,
// material or normal. Use 16m sampling and a small bisection; this leaves
// the authoritative 4m gameplay ray unchanged and avoids hundreds of
// density queries per viewport ray when moving the camera in two axes.
function volumeStreamingGround(origin,direction,sample,bound,maxDistance=1350){
 const step=VOLUME_VOXEL;let first=step;
 // Skip only samples outside the conservative edited-world air bound.
 // Keep the original lattice (including the sample immediately before entry)
 // and the exact bisection; this changes neither ray nor resulting cell.
 const c=vdot(origin,origin)-bound*bound;
 if(bound>0&&c>0){const a=vdot(direction,direction),b=vdot(origin,direction),disc=b*b-a*c;if(b>=0||disc<0||a<=0)return null;const entry=c/(-b+Math.sqrt(disc));if(entry>maxDistance)return null;first=Math.max(step,Math.floor(entry/step)*step);}
 else if(sample(origin)>0)return null;
 for(let distance=first;distance<=maxDistance;distance+=step){const p=vadd(origin,vscale(direction,distance));if(sample(p)<0)continue;let a=distance-step,b=distance;for(let i=0;i<5;i++){const m=(a+b)*.5;if(sample(vadd(origin,vscale(direction,m)))>=0)b=m;else a=m;}return vadd(origin,vscale(direction,(a+b)*.5));}return null;
}
export function volumeCameraGroundChunkIds(world,camera,densityQuery=sampleVolumeDensity){
 if(!camera||camera.interior||camera.pitch>.48||camera.cutaway>.06)return [];
 const exact=densityQuery===sampleVolumeDensity,bound=exact?volumeGuaranteedAirRadius(world):0,sample=exact?createVolumeLocalDensitySampler(world):p=>densityQuery(world,p);
 const ids=new Set();
 for(const fy of [.94,.78,.63])for(const fx of [.5,.25,.75,.03,.97]){
  const ray=planetScreenRay(camera,camera.width*fx,camera.height*fy),near=vadd(ray.origin,vscale(ray.direction,camera.near/Math.max(.001,vdot(ray.direction,camera.view)))),hit=volumeStreamingGround(near,ray.direction,sample,bound);
  if(!hit)continue;
  // Include both cells where a marching-cubes surface touches a chunk edge.
  ids.add(volumeChunkKey(hit));const normal=vnorm(hit);ids.add(volumeChunkKey(vadd(hit,vscale(normal,3))));ids.add(volumeChunkKey(vsub(hit,vscale(normal,3))));
 }
 return [...ids].slice(0,20);
}

// A worker may finish after a rapid yaw/pitch change. Its physical rays
// are valid for the captured camera, not necessarily the current viewport.
// Keep the previous continuous backing and request the latest view instead
// of queuing an obsolete ring of full-resolution chunks.
export function volumeGroundScanRelevant(captured,current){
 if(!captured||!current||current.interior||current.cutaway>.06||current.pitch>.48)return false;
 const d=vsub(captured.eye,current.eye);
 return vdot(d,d)<=135*135&&vdot(captured.view,current.view)>=.965&&vdot(captured.right,current.right)>=.965
  &&Math.abs(captured.scale-current.scale)<=140&&Math.abs(captured.pitch-current.pitch)<=.20
  &&Math.abs(captured.width-current.width)<=40&&Math.abs(captured.height-current.height)<=40
  &&Math.abs((captured.perspective??1)-(current.perspective??1))<=.08;
}

// A physical cave has no planetary backing behind an unloaded density mesh.
// Sample the real first rock hit throughout the viewport (including ceiling
// and walls) on a worker; keep the eye's chunk and all visible boundary
// neighbours before spending the budget on remote surface/mouth geometry.
export function volumeCameraCaveChunkIds(world,camera){
 if(!camera?.interior)return [];
 const sample=createVolumeSharedDensitySampler(world,4096),scores=new Map();
 const add=(id,weight)=>scores.set(id,(scores.get(id)??0)+weight);
 const eye=volumeChunkKey(camera.eye);add(eye,1e6);
 for(const fy of [.03,.125,.25,.375,.5,.625,.75,.875,.97])for(const fx of [.03,.10,.20,.30,.40,.50,.60,.70,.80,.90,.97]){
  const ray=planetScreenRay(camera,camera.width*fx,camera.height*fy),cos=vdot(ray.direction,camera.view);
  if(cos<=.001)continue;
  const hit=raycastVolumeContact(world,ray.origin,ray.direction,Math.min(1450,camera.far/cos),sample);if(!hit)continue;
  const weight=1+(fx===.50?1:0)+(fy===.50?1:0);
  add(volumeChunkKey(hit.point),weight*4);
  // A triangle crossing a chunk boundary is owned by both real neighbours.
  for(let k=0;k<3;k++)for(const sign of [-1,1]){const p=[...hit.point];p[k]+=sign*VOLUME_VOXEL;const id=volumeChunkKey(p);if(id!==volumeChunkKey(hit.point))add(id,weight);}
 }
 return [...scores].sort((a,b)=>b[1]-a[1]).slice(0,24).map(([id])=>id);
}
export function volumeCaveScanRelevant(captured,current){
 if(!captured?.interior||!current?.interior)return false;
 const d=vsub(captured.eye,current.eye);
 return vdot(d,d)<=145*145&&vdot(captured.view,current.view)>=.94&&vdot(captured.right,current.right)>=.94
  &&Math.abs(captured.scale-current.scale)<=140&&Math.abs(captured.width-current.width)<=40&&Math.abs(captured.height-current.height)<=40&&Math.abs((captured.perspective??1)-(current.perspective??1))<=.08;
}
