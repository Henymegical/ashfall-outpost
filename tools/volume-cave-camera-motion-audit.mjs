import {performance} from 'node:perf_hooks';
import {createPlanetVolume,vlength,vnorm,vscale,vadd,vsub,vdot,volumeDepth,sampleVolumeDensity} from '../shared/simulation/planet-volume.js';
import {raycastVolume} from '../shared/simulation/planet-volume-mesh.js';
import {planetTangentBasis,projectPlanetPoint} from '../shared/simulation/planet-camera.js';
import {createVolumePlayer,volumeCanOccupy} from '../shared/simulation/planet-volume-player.js';
import {safeVolumeInteriorLens} from '../src/volume-interior-camera.js';
import {makeVolumePhysicalDollyCamera as old} from './volume-dolly-reference.mjs';
import {makeVolumePhysicalDollyCamera as next} from '../src/volume-physical-dolly-camera.js';
import {projectVolumeHumanPose} from '../src/volume-human-projection.js';
const seed=Number(process.argv[2]||2027),w=createPlanetVolume(seed),poses=[];
for(const q of [...w.mouth.tunnel,...w.mouth.branches.flatMap(b=>b.path)]){
 const n=vnorm(q),hit=raycastVolume(w,vadd(q,vscale(n,10)),vscale(n,-1),140);if(!hit)continue;const p=vadd(hit.point,vscale(n,1.2));if(!volumeCanOccupy(w,p)||volumeDepth(w,p)<120)continue;poses.push(createVolumePlayer(w,{position:p}));
}
function run(fn){const start=performance.now();let frames=0,worst=0,worstScale=0,hard=0,scaleHard=0,eyeRock=0,nearFail=0,distances=[],meanFov=0;
 for(const a of poses){
  const rig={};let prev=null;
  for(let i=0;i<240;i++){
   const yaw=i*.062+Math.sin(i*.18)*.03,pitch=.15+Math.sin(i*.055)*.96;
   const opts={yaw,pitch,distance:230,width:1900,height:950,dt:1000/72,pixelsPerUnit:1.5732181212};
   const c=fn(w,a,rig,opts),q=fn===old?projectPlanetPoint(c,a.position):projectVolumeHumanPose(c,a.position,true),scale=q?.scale??c.scale/c.distance;
   if(sampleVolumeDensity(w,c.eye)>=0)eyeRock++;
   if(i%8===0&&!safeVolumeInteriorLens(w,c,a.position,scale).interiorNearClear)nearFail++;
   if(prev){const ratio=prev.distance/c.distance,scaleRatio=Math.max(scale/prev.scale,prev.scale/scale);worst=Math.max(worst,ratio);worstScale=Math.max(worstScale,scaleRatio);if(ratio>1.5)hard++;if(scaleRatio>1.5)scaleHard++;}
   distances.push(c.distance);meanFov+=c.fov;prev={distance:c.distance,scale};frames++;
  }
 }
 return {ms:performance.now()-start,frames,worst,worstScale,hard,scaleHard,eyeRock,nearFail,meanDistance:distances.reduce((a,b)=>a+b,0)/frames,meanFov:meanFov/frames};
}
console.log('DOLLY_AUDIT', JSON.stringify({seed,poses:poses.length,old:run(old),next:run(next)}));
