// Actual camera queries only; same physical density, sample spacing and ray
// tolerances as the previous render path. CPU timings, not browser FPS.
import assert from 'node:assert/strict';
import {createPlanetVolume,sampleVolumeDensity,volumeGuaranteedAirRadius,planetSurfaceRadius,excavateVolume,vadd,vsub,vscale,vnorm,vlength,vdot} from '../shared/simulation/planet-volume.js';
import {createVolumePlayer,volumeCanOccupy} from '../shared/simulation/planet-volume-player.js';
import {raycastVolume} from '../shared/simulation/planet-volume-mesh.js';
import {makePlanetCamera,planetTangentBasis,planetScreenRay,projectPlanetPoint} from '../shared/simulation/planet-camera.js';
import {makeVolumePhysicalDollyCamera} from '../src/volume-physical-dolly-camera.js';
import {interiorAirDistance,safeVolumeExteriorCamera} from '../src/volume-interior-camera.js';
import {volumeCameraRayBlocked} from '../src/volume-surface-depth.js';
import {volumeTerrainStarExposure} from '../src/volume-star-exposure.js';
import {volumeCaveDecorCandidates} from '../src/volume-cave-decor.js';
import {caveDecorPhysicalSamples} from '../src/volume-cave-decor-visibility.js';
const exact=(w,p)=>sampleVolumeDensity(w,p),cases={cave:[],visibility:[],stellar:[],exterior:[]};
for(const seed of [512,117167442,1313]){
 const world=createPlanetVolume(seed),radial=vnorm([-.11,.07,1]),r=planetSurfaceRadius(world,radial),pit=vscale(radial,r-12);excavateVolume(world,pit,42);
 for(const q of [...world.mouth.tunnel,...world.mouth.branches.flatMap(b=>b.path)].slice(0,20)){
  const n=vnorm(q),hit=raycastVolume(world,vadd(q,vscale(n,10)),vscale(n,-1),140);if(!hit)continue;const pos=vadd(hit.point,vscale(n,1.2));if(!volumeCanOccupy(world,pos))continue;const actor=createVolumePlayer(world,{position:pos}),frame=actor.frame,anchor=vadd(actor.position,vscale(frame.up,15));
  const decor=volumeCaveDecorCandidates(world,pos).slice(0,10);
  for(let i=0;i<8;i++){const yaw=i*Math.PI/4,pitch=-.7+(i%4)*.5,nominal=makePlanetCamera(pos,frame,{yaw,pitch,distance:230,perspective:1});cases.cave.push([world,anchor,vsub(nominal.eye,nominal.target),230]);
   const camera=makeVolumePhysicalDollyCamera(world,actor,{}, {yaw,pitch,distance:230});for(const d of decor){for(const point of caveDecorPhysicalSamples(d,camera).slice(0,2)){const q=projectPlanetPoint(camera,point);if(!q)continue;const ray=planetScreenRay(camera,q.x,q.y),distance=vlength(vsub(point,ray.origin));if(distance>=5)cases.visibility.push([world,ray.origin,ray.direction,distance]);}}
  }
 }
 const surface=world.mouth.approach,frame=planetTangentBasis(surface);
 for(let i=0;i<60;i++){const angle=i*Math.PI/30,local=vnorm(vadd(surface,vadd(vscale(frame.right,Math.cos(angle)*380),vscale(frame.forward,Math.sin(angle)*380)))),p=vscale(local,planetSurfaceRadius(world,local));for(const elev of [.08,.32,.72]){const star=vnorm(vadd(vscale(planetTangentBasis(p).right,Math.sqrt(1-elev*elev)),vscale(vnorm(p),elev)));cases.stellar.push([world,p,star,12]);}
  const base=makePlanetCamera(pit,planetTangentBasis(pit),{yaw:angle,pitch:.055+1.4*(i%12)/11,distance:580,perspective:.16,zoom:.8,width:1920,height:1080});cases.exterior.push([world,base,pit,1.324815]);
 }
}
const fns={cave:interiorAirDistance,visibility:volumeCameraRayBlocked,stellar:volumeTerrainStarExposure,exterior:safeVolumeExteriorCamera},results={};
for(const [kind,list] of Object.entries(cases)){assert.ok(list.length>100);const f=fns[kind],previous=args=>{if(kind!=='exterior')return f(...args,exact);const bound=volumeGuaranteedAirRadius(args[0])**2;return f(...args,(w,p)=>vdot(p,p)>bound?-64:sampleVolumeDensity(w,p));},old=list.map(previous),current=list.map(args=>f(...args));assert.deepEqual(current,old,kind+' exact outputs');const a=[],b=[];for(let repeat=0;repeat<9;repeat++){for(const [series,slow] of repeat%2?[[b,false],[a,true]]:[[a,true],[b,false]]){const start=performance.now();for(const args of list)slow?previous(args):f(...args);series.push(performance.now()-start);}}const median=v=>v.sort((a,b)=>a-b)[Math.floor(v.length/2)];results[kind]={queries:list.length,oldMs:median(a),newMs:median(b),...(kind==='visibility'?{blocked:current.filter(Boolean).length}:{} )};}
console.log('CAMERA_DENSITY_AUDIT_PASS',JSON.stringify(results));
