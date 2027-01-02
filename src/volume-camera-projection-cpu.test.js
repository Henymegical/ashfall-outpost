import test from 'node:test';import assert from 'node:assert/strict';
import {projectPlanetPoint,makePlanetCamera,planetTangentBasis} from '../shared/simulation/planet-camera.js';
import {createPlanetVolume,vsub,vdot,VOLUME_CHUNK} from '../shared/simulation/planet-volume.js';
import {volumeSurfaceProps} from '../shared/simulation/volume-surface.js';import {volumeUnitCenter} from '../shared/simulation/volume-grid.js';
import {volumeTerrainMeshVisible,localVolumeChunkIds} from './planet-volume-renderer.js';
const previous=(camera,p)=>{const d=vsub(p,camera.eye),z=vdot(d,camera.view);if(z<=camera.near||z>camera.far)return null;const blend=camera.perspective??1,s=camera.scale/(camera.distance*(1-blend)+z*blend);return {x:camera.width/2+vdot(d,camera.right)*s,y:camera.height/2-vdot(d,camera.up)*s,z,scale:s};};
const oldCull=(camera,center)=>{const rel=vsub(center,camera.eye),z=vdot(rel,camera.view),r=VOLUME_CHUNK*.88,w=camera.distance*(1-(camera.perspective??1))+Math.max(camera.near,z+r)*(camera.perspective??1);return !(z+r<camera.near||z-r>camera.far||Math.abs(vdot(rel,camera.right))>camera.width*w/(2*camera.scale)+r||Math.abs(vdot(rel,camera.up))>camera.height*w/(2*camera.scale)+r);};
test('scalar projections and terrain culls preserve exact mathematical outputs at all optical angles',()=>{
 let compared=0,clipped=0;
 for(const seed of [512,117167442,1313]){
  const world=createPlanetVolume(seed),p=world.mouth.approach,pts=volumeSurfaceProps(world,p,new Map(),1050).map(q=>volumeUnitCenter(world,q)),frame=planetTangentBasis(p),centers=localVolumeChunkIds(p,2).map(id=>id.split(':').map(v=>(Number(v)+.5)*VOLUME_CHUNK));
  for(let i=0;i<30;i++){const camera=makePlanetCamera(p,frame,{yaw:i*.38,pitch:.055+1.4*(i%10)/9,distance:[180,580,1050][i%3],perspective:[0,.16,1][i%3],zoom:[.8,1.8,6][i%3],near:i%2?3:-200,width:1920,height:1080});
   for(const at of [camera.eye,...pts]){const a=projectPlanetPoint(camera,at);assert.deepEqual(a,previous(camera,at));compared++;if(!a)clipped++;}
   for(const c of centers)assert.equal(volumeTerrainMeshVisible(camera,c),oldCull(camera,c));
  }
 }
 assert.ok(compared>20000&&clipped>1000);
});
