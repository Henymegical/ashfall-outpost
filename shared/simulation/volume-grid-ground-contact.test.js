import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlanetVolume,planetSurfaceRadius,vscale,excavateVolume,terraformVolumeSurface,volumeBrushSurfaceRadius,vnorm} from './planet-volume.js';
import {raycastVolume} from './planet-volume-mesh.js';
import {physicalVolumeGridGround,volumeGridToRadial,radialToVolumeGrid,volumeUnitCenter} from './volume-grid.js';
const original=(w,x,y,faceHint)=>{const n=volumeGridToRadial(x,y,faceHint);if(!n)return null;const r=planetSurfaceRadius(w,n);return raycastVolume(w,vscale(n,r+80),vscale(n,-1),360)?.point??vscale(n,r);};
test('physical ground contacts match the complete old ray across real excavation and fill and chart seams',()=>{
 let checked=0;
 for(const seed of [7,512,117167442]){
  const w=createPlanetVolume(seed),n=vnorm([.13,.08,1]),r=planetSurfaceRadius(w,n),point=vscale(n,r),cell=radialToVolumeGrid(point);
  const coords=[];for(let i=-5;i<=5;i++)for(let j=-5;j<=5;j++)coords.push([cell.x+i*16,cell.y+j*16]);
  for(const [x,y] of [[5,5],[6142,6142],[8193,1],[14334,6100],[16385,2],[4,8193],[8193,8193],[16385,8193]])coords.push([x,y]);
  for(let pass=0;pass<3;pass++){
   if(pass===1)assert.ok(excavateVolume(w,vscale(n,r-13),36).changed);
   if(pass===2){const current=volumeBrushSurfaceRadius(w,n),fill=terraformVolumeSurface(w,vscale(n,current),r,48,100,{regolith:true,restore:true});assert.equal(fill.error,null);assert.ok(fill.changed&&fill.filled);}
   for(const [x,y] of coords){assert.deepEqual(physicalVolumeGridGround(w,x,y,{accurate:true}),original(w,x,y));checked++;}
  }
  const drill={kind:'drill',x:Math.floor(cell.x/32)*32,y:Math.floor(cell.y/32)*32,w:64,h:64,volumeGrid:true};
  const support=[[drill.x,drill.y],[drill.x+64,drill.y],[drill.x+64,drill.y+64],[drill.x,drill.y+64]].map(([x,y])=>Math.hypot(...original(w,x,y,'pz'))).sort((a,b)=>a-b);
  assert.deepEqual(volumeUnitCenter(w,drill,{accurate:true}),vscale(volumeGridToRadial(drill.x+32,drill.y+32,'pz'),(support[1]+support[2])/2));
 }
 assert.ok(checked>=1100);
});
