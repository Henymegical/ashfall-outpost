import {createPlanetVolume} from '../shared/simulation/planet-volume.js';
import {meshVolumeSection} from '../shared/simulation/planet-volume-mesh.js';
let world=null,epoch=-1;
self.onmessage=({data})=>{
 try{
  if(!world||world.seed!==data.seed||epoch!==data.epoch){world=createPlanetVolume(data.seed,data.raw);epoch=data.epoch;}
  const mesh=meshVolumeSection(world,data.position,data.height,{radius:512,step:16,slope:data.slope,rear:data.rear,preferWalk:data.preferWalk});
  self.postMessage({token:data.token,epoch,position:data.position,height:data.height,slope:data.slope,rear:data.rear,preferWalk:data.preferWalk,mesh},[mesh.positions.buffer,mesh.normals.buffer,mesh.colors.buffer,...(mesh.aperture?[mesh.aperture.mask.buffer,...(mesh.aperture.roof?[mesh.aperture.roof.buffer,mesh.aperture.floor.buffer]:[])]:[])]);
 }catch(error){self.postMessage({token:data.token,error:String(error)});}
};
