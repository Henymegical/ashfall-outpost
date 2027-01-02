import {VOLUME_VOXEL,sampleVolumeDensity,volumeChunkKey,vnorm,vscale,vadd,vsub,vdot} from '../shared/simulation/planet-volume.js';
import {planetScreenRay} from '../shared/simulation/planet-camera.js';
// Streaming selection needs a cell key, not a cursor-accurate contact,
// material or normal. Use 16m sampling and a small bisection; this leaves
// the authoritative 4m gameplay ray unchanged and avoids hundreds of
// density queries per viewport ray when moving the camera in two axes.
function volumeStreamingGround(world,origin,direction,maxDistance=1350){
 if(sampleVolumeDensity(world,origin)>0)return null;
 const step=VOLUME_VOXEL;for(let distance=step;distance<=maxDistance;distance+=step){const p=vadd(origin,vscale(direction,distance));if(sampleVolumeDensity(world,p)<0)continue;let a=distance-step,b=distance;for(let i=0;i<5;i++){const m=(a+b)*.5;if(sampleVolumeDensity(world,vadd(origin,vscale(direction,m)))>=0)b=m;else a=m;}return vadd(origin,vscale(direction,(a+b)*.5));}return null;
}
export function volumeCameraGroundChunkIds(world,camera){
 if(!camera||camera.interior||camera.pitch>.48||camera.cutaway>.06)return [];
 const ids=new Set();
 for(const fy of [.94,.78,.63])for(const fx of [.5,.25,.75,.03,.97]){
  const ray=planetScreenRay(camera,camera.width*fx,camera.height*fy),near=vadd(ray.origin,vscale(ray.direction,camera.near/Math.max(.001,vdot(ray.direction,camera.view)))),hit=volumeStreamingGround(world,near,ray.direction);
  if(!hit)continue;
  // Include both cells where a marching-cubes surface touches a chunk edge.
  ids.add(volumeChunkKey(hit));const normal=vnorm(hit);ids.add(volumeChunkKey(vadd(hit,vscale(normal,3))));ids.add(volumeChunkKey(vsub(hit,vscale(normal,3))));
 }
 return [...ids].slice(0,20);
}
