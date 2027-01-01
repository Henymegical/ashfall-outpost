import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlanetVolume,sampleVolumeDensity,vnorm,vlength,vadd,vscale} from './planet-volume.js';
import {planetTangentBasis} from './planet-camera.js';
import {volumeCanOccupy} from './planet-volume-player.js';
import {caveWalkSlice,caveSectionRoof} from './volume-cave-walk-slice.js';
import {meshVolumeSection} from './planet-volume-mesh.js';

test('actual deep natural tunnel walkable section follows uphill and downhill floors, not a flat cap',()=>{
 const w=createPlanetVolume(7),center=[704.9730521014752,138.4237025987025,2737.5689550413013],f=planetTangentBasis(center),base=vlength(center)+26,chart={base,side:65,n:32,step:16,radial:f.up,right:f.right,forward:f.forward};
 const r=caveWalkSlice(w,center,chart);assert.ok(r.count>100&&r.count<1000);assert.ok(r.max-r.min>120);
 let tested=0,high=0,low=0;
 for(let i=0;i<r.mask.length;i++)if(r.mask[i]){
  const dir=vnorm(vadd(vscale(chart.radial,base),vadd(vscale(chart.right,(i%65-32)*16),vscale(chart.forward,(Math.floor(i/65)-32)*16))));
  const ground=vscale(dir,r.floor[i]);assert.ok(volumeCanOccupy(w,vscale(dir,r.floor[i]+1.5)));assert.ok(sampleVolumeDensity(w,vscale(dir,r.floor[i]-1.5))>=0);
  const cut=caveSectionRoof({...chart,...r},ground)-r.floor[i];assert.ok(cut>=19&&cut<=53);
  assert.ok(sampleVolumeDensity(w,vscale(dir,r.floor[i]+cut))<0,'cut stays inside actual air, not above low ceiling');
  if(cut>39)high++;if(cut<30)low++;tested++;
 }
 assert.equal(tested,r.count);assert.ok(high>10&&low>10,'taller walls away, open nearby working space');
 const mesh=meshVolumeSection(w,center,26,{radius:512,step:16});assert.ok(mesh.aperture?.roof);assert.ok(mesh.connectivity.walkable>100&&mesh.connectivity.span>120);
 assert.equal(w.edits.size,0,'renderer never excavates');
});
test('the real entrance transition can prepare its connected floor at a high temporary visual roof without editing rock',()=>{
 const w=createPlanetVolume(7),center=[384.45230668707956,146.88519788946073,2950.3955856725843];
 const mesh=meshVolumeSection(w,center,80,{radius:512,step:16,preferWalk:true});
 assert.ok(mesh.aperture?.roof,'real walkable roof available before low visual cut');
 assert.ok(mesh.connectivity.walkable>3&&mesh.connectivity.hiddenAir>=0);
 assert.ok(Math.abs(mesh.aperture.base-vlength(center)-32)<1e-6,'stable local walk chart');
 assert.equal(w.edits.size,0);
});
