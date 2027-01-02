import {createPlanetVolume,vlength,vnorm,vscale,vadd,vdot,vsub,volumeDepth,volumeChunkKey,createVolumeSharedDensitySampler,sampleVolumeDensity} from '../shared/simulation/planet-volume.js';
import {raycastVolume,raycastVolumeContact} from '../shared/simulation/planet-volume-mesh.js';
import {planetTangentBasis,planetScreenRay} from '../shared/simulation/planet-camera.js';
import {createVolumePlayer,volumeCanOccupy} from '../shared/simulation/planet-volume-player.js';
import {makeVolumePhysicalDollyCamera} from '../src/volume-physical-dolly-camera.js';
import {safeVolumeInteriorLens} from '../src/volume-interior-camera.js';
import {volumeCameraCaveChunkIds} from '../src/volume-streaming-ground.js';
import {localVolumeChunkIds,volumeTerrainMeshVisible,volumeMouthPatchIds,volumeCaveStreamingPlan} from '../src/planet-volume-renderer.js';
const w=createPlanetVolume(Number(process.argv[2]||512)),sample=createVolumeSharedDensitySampler(w);
let count=0,clipped=0,unloaded=0,newUnloaded=0,culled=0,clear=0,solid=0,eyeRock=0;let worst=[];
const positions=[];
for(const q of [...w.mouth.tunnel,...w.mouth.branches.flatMap(b=>b.path)]){
 const n=vnorm(q),hit=raycastVolume(w,vadd(q,vscale(n,10)),vscale(n,-1),140);if(!hit)continue;const pos=vadd(hit.point,vscale(n,1.2));if(!volumeCanOccupy(w,pos)||volumeDepth(w,pos)<120)continue;
 const a=createVolumePlayer(w,{position:pos});positions.push(a);
}
console.log('POSITIONS',positions.map(a=>[a.position.map(Math.round),Math.round(volumeDepth(w,a.position))]));
for(const a of positions)for(let yaw=0;yaw<Math.PI*2;yaw+=Math.PI/4)for(const pitch of [-.5,.1,.6,1.0]){
 let c=makeVolumePhysicalDollyCamera(w,a,{}, {yaw,pitch,distance:230,width:960,height:540,pixelsPerUnit:.66});
 c=safeVolumeInteriorLens(w,c,a.position,.66);
 const desired=new Set(localVolumeChunkIds(a.position));
 const mouths=[...w.entrances].map(m=>({center:m.tunnel[1],distance:vlength(vsub(m.surface,a.position))})).filter(m=>m.distance<2200).sort((a,b)=>a.distance-b.distance).slice(0,2);
 for(const m of mouths)for(const id of volumeMouthPatchIds(m.center))if(desired.size<48||desired.has(id))desired.add(id);
 for(const id of localVolumeChunkIds(a.position,2))if(desired.size<48)desired.add(id);
 if(sampleVolumeDensity(w,c.eye)>=0){eyeRock++;continue;}
 const next=new Set(volumeCaveStreamingPlan(a.position,c,volumeCameraCaveChunkIds(w,c)));
 for(const m of mouths)for(const id of volumeMouthPatchIds(m.center))if(next.size<64)next.add(id);
 const stats={newUnloaded:0,depth:Math.round(volumeDepth(w,a.position)),yaw,pitch,dist:c.distance,clipped:0,unloaded:0,culled:0,clear:0,solid:0};
 for(let y=15;y<540;y+=30)for(let x=15;x<960;x+=30){
  const ray=planetScreenRay(c,x,y),factor=vdot(ray.direction,c.view),max=c.far/factor;
  const hit=raycastVolumeContact(w,ray.origin,ray.direction,Math.max(max+360,1100),sample);count++;
  if(!hit){stats.clear++;clear++;continue;}
  if(hit.distance>max){stats.clipped++;clipped++;continue;}
  solid++;stats.solid++;const id=volumeChunkKey(hit.point);
  if(!next.has(id)){newUnloaded++;stats.newUnloaded++;}
  if(!desired.has(id)){unloaded++;stats.unloaded++;}
  else if(!volumeTerrainMeshVisible(c,id.split(':').map(n=>(Number(n)+.5)*256))){culled++;stats.culled++;}
 }
 if(stats.clipped+stats.unloaded+stats.culled>0)worst.push(stats);
}
console.log('CAVE_RAY_COVERAGE',JSON.stringify({count,solid,clipped,unloaded,newUnloaded,culled,clear,eyeRock,worst:worst.sort((a,b)=>(b.clipped+b.unloaded+b.culled)-(a.clipped+a.unloaded+a.culled)).slice(0,10)}));
