import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlanetVolume,volumeIceDistrict,volumeGeology,planetSurfaceRadius,vscale} from '../shared/simulation/planet-volume.js';
import {createVolumeIceSurfacePatch,volumeIceSurfaceDirection,volumeIceSurfaceUV} from './volume-ice-surface.js';
test('the same ice surface coordinates and real geology feed fine and distant terrain on different seeds',()=>{
 for(const seed of [7,512,1313,117167442]){
  const world=createPlanetVolume(seed),patch=createVolumeIceSurfacePatch(world,64),district=volumeIceDistrict(world);
  let ice=0,rock=0;
  for(let y=0;y<patch.size;y++)for(let x=0;x<patch.size;x++){
   const n=volumeIceSurfaceDirection(district,world.radius,(2*(x+.5)/patch.size-1)*patch.span,(2*(y+.5)/patch.size-1)*patch.span),r=planetSurfaceRadius(world,n),k=(y*patch.size+x)*4;
   const want=volumeGeology(world,vscale(n,r-2))==='ice';assert.equal(patch.data[k]===255,want);
   if(want)ice++;else rock++;
   const near=volumeIceSurfaceUV(patch,vscale(n,r)),far=volumeIceSurfaceUV(patch,vscale(n,r-8));
   if(near){assert.ok(Math.abs(near[0]-(x+.5)/patch.size)<1e-10);assert.ok(Math.abs(near[1]-(y+.5)/patch.size)<1e-10);assert.ok(far.every((v,i)=>Math.abs(v-near[i])<1e-10));}
   else assert.equal(want,false);
   const relief=world.radius-256+(patch.data[k+1]*256+patch.data[k+2])/8;assert.ok(Math.abs(relief-r)<=.063);
  }
  assert.ok(ice>300&&rock>1000);
  assert.equal(volumeIceSurfaceUV(patch,vscale(district.radial,-1)),null);
 }
});
