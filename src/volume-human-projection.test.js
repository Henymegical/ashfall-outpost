import test from 'node:test';
import assert from 'node:assert/strict';
import {projectVolumeHumanPose} from './volume-human-projection.js';
import {makeVolumePhysicalDollyCamera} from './volume-physical-dolly-camera.js';
import {safeVolumeInteriorLens} from './volume-interior-camera.js';
import {makePlanetCamera,planetTangentBasis,projectPlanetPoint} from '../shared/simulation/planet-camera.js';
import {createVolumePlayer,volumeCanOccupy} from '../shared/simulation/planet-volume-player.js';
import {createPlanetVolume,volumeDepth,vnorm,vscale,vadd,sampleVolumeDensity} from '../shared/simulation/planet-volume.js';
import {raycastVolume} from '../shared/simulation/planet-volume-mesh.js';
test('the surface pose remains exactly unchanged; physical close view projects a human at the torso plane',()=>{
 const feet=[0,0,2900],actor={position:feet,frame:planetTangentBasis(feet)},surface=makePlanetCamera(feet,actor.frame,{yaw:.5,pitch:.6,distance:580,perspective:.16});
 assert.deepEqual(projectVolumeHumanPose(surface,feet,true),projectPlanetPoint(surface,feet));
 const c=makeVolumePhysicalDollyCamera({},actor,{}, {yaw:.5,pitch:-.85,distance:230,pixelsPerUnit:1.55,density:(_w,p)=>Math.hypot(p[0],p[1],p[2]-2915)<9?-20:10});
 const q=projectVolumeHumanPose(c,feet,true);assert.ok(q&&Number.isFinite(q.x)&&Number.isFinite(q.y)&&Number.isFinite(q.scale));
 assert.ok(Math.abs(q.scale-c.scale/c.distance)<1e-8,'same physical body plane, no foot-plane singularity or artificial scale factor');
});
test('real stationary cave orbit avoids abrupt camera retractions and foot projection scale spikes',()=>{
 let frames=0,worst=0,worstScale=0;
 for(const seed of [512,2027]){
  const world=createPlanetVolume(seed);
  for(const q of [...world.mouth.tunnel,...world.mouth.branches.flatMap(b=>b.path)]){
   const n=vnorm(q),hit=raycastVolume(world,vadd(q,vscale(n,10)),vscale(n,-1),140);if(!hit)continue;const pos=vadd(hit.point,vscale(n,1.2));if(!volumeCanOccupy(world,pos)||volumeDepth(world,pos)<120)continue;
   const actor=createVolumePlayer(world,{position:pos}),rig={};let prior=null;
   for(let i=0;i<240;i++){
    const yaw=i*.062+Math.sin(i*.18)*.03,pitch=.15+Math.sin(i*.055)*.96;
    const c=makeVolumePhysicalDollyCamera(world,actor,rig,{yaw,pitch,distance:230,width:1900,height:950,dt:1000/72,pixelsPerUnit:1.5732181212}),q=projectVolumeHumanPose(c,actor.position,true);assert.ok(q);
    assert.ok(sampleVolumeDensity(world,c.eye)<0);assert.equal(c.yaw,yaw);if(i%8===0)assert.ok(safeVolumeInteriorLens(world,c,actor.position,q.scale).interiorNearClear);
    if(prior){worst=Math.max(worst,prior.distance/c.distance);worstScale=Math.max(worstScale,q.scale/prior.scale,prior.scale/q.scale);}
    prior={distance:c.distance,scale:q.scale};frames++;
   }
  }
 }
 assert.ok(frames>=8000);assert.ok(worst<1.25&&worstScale<1.25,JSON.stringify({frames,worst,worstScale}));
});
